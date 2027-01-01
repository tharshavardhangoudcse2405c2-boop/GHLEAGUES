import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Download,
  Eye,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { ConfirmModal } from '../../components/ConfirmModal';
import { useAuth } from '../../context/AuthContext';
import { logAdminAction } from '../../lib/adminAudit';
import { db, makeSafeId } from '../../lib/firebase';
import { downloadDataUrl } from '../../lib/media';
import { formatDate, formatINR } from '../../lib/scoring';
import type {
  PaymentScreenshot,
  PaymentSubmission,
  PaymentSubmissionStatus,
  Team,
  TournamentRegistration,
} from '../../lib/types';

type FilterTab =
  | 'All Payments'
  | 'Pending Verification'
  | 'UTR Matched'
  | 'UTR Mismatched'
  | 'Manual Review'
  | 'Amount Mismatch'
  | 'Approved'
  | 'Rejected'
  | 'Resubmission Required';

const FILTER_TABS: FilterTab[] = [
  'All Payments',
  'Pending Verification',
  'UTR Matched',
  'UTR Mismatched',
  'Manual Review',
  'Amount Mismatch',
  'Approved',
  'Rejected',
  'Resubmission Required',
];

export function AdminQrPaymentsPage() {
  const { user, profile } = useAuth();
  const [submissions, setSubmissions] = useState<PaymentSubmission[]>([]);
  const [filter, setFilter] = useState<FilterTab>('All Payments');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Screenshot viewer + comparison modal
  const [viewing, setViewing] = useState<PaymentSubmission | null>(null);
  const [screenshot, setScreenshot] = useState<PaymentScreenshot | null>(null);
  const [linkedReg, setLinkedReg] = useState<TournamentRegistration | null>(null);
  const [linkedTeam, setLinkedTeam] = useState<Team | null>(null);
  const [loadingShot, setLoadingShot] = useState(false);
  const [zoom, setZoom] = useState(1);

  // In-app confirmation modals (replaces blocked window.confirm / window.prompt)
  const [approveTarget, setApproveTarget] = useState<PaymentSubmission | null>(null);
  const [actionModal, setActionModal] = useState<{
    sub: PaymentSubmission;
    mode: 'reject' | 'resubmit';
  } | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const snap = await getDocs(query(collection(db, 'paymentSubmissions'), limit(300)));
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as PaymentSubmission)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setSubmissions(rows);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Unable to load payment submissions: ${err.message}`
          : 'Unable to load payment submissions. Check administrator permissions.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return submissions.filter((s) => {
      if (filter === 'Pending Verification') {
        if (s.status !== 'Pending Verification' && s.status !== 'Pending Admin Approval' && s.status !== 'Pending OCR') return false;
      } else if (filter === 'UTR Matched') {
        if (s.utrMatchStatus !== 'MATCH' && s.status !== 'UTR Matched') return false;
      } else if (filter === 'UTR Mismatched') {
        if (s.utrMatchStatus !== 'MISMATCH' && s.status !== 'UTR Mismatched') return false;
      } else if (filter !== 'All Payments') {
        if (s.status !== filter) return false;
      }
      if (
        q &&
        !(s.submissionCode || '').toLowerCase().includes(q) &&
        !(s.registrationId || '').toLowerCase().includes(q) &&
        !(s.utrNumber || '').toLowerCase().includes(q) &&
        !(s.extractedUtr || '').toLowerCase().includes(q) &&
        !(s.playerName || '').toLowerCase().includes(q) &&
        !(s.teamName || '').toLowerCase().includes(q) &&
        !(s.tournamentName || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [submissions, filter, search]);

  const counts = useMemo(
    () => ({
      pending: submissions.filter(
        (s) => s.status === 'Pending Verification' || s.status === 'Pending Admin Approval' || s.status === 'Manual Review',
      ).length,
      matched: submissions.filter((s) => s.utrMatchStatus === 'MATCH').length,
      mismatched: submissions.filter((s) => s.utrMatchStatus === 'MISMATCH').length,
      amountMismatch: submissions.filter((s) => s.status === 'Amount Mismatch').length,
      approved: submissions.filter((s) => s.status === 'Approved').length,
      rejected: submissions.filter((s) => s.status === 'Rejected').length,
    }),
    [submissions],
  );

  const openViewer = async (sub: PaymentSubmission) => {
    setViewing(sub);
    setScreenshot(null);
    setLinkedReg(null);
    setLinkedTeam(null);
    setZoom(1);
    setLoadingShot(true);
    setError('');
    try {
      const [shotSnap, regSnap, teamSnap] = await Promise.all([
        getDoc(doc(db, 'paymentScreenshots', sub.id)),
        sub.registrationId ? getDoc(doc(db, 'tournamentRegistrations', sub.registrationId)) : Promise.resolve(null),
        sub.teamId ? getDoc(doc(db, 'teams', sub.teamId)) : Promise.resolve(null),
      ]);
      if (shotSnap.exists()) {
        setScreenshot(shotSnap.data() as PaymentScreenshot);
      }
      if (regSnap && regSnap.exists()) {
        setLinkedReg({ id: regSnap.id, ...regSnap.data() } as TournamentRegistration);
      }
      if (teamSnap && teamSnap.exists()) {
        setLinkedTeam({ id: teamSnap.id, ...teamSnap.data() } as Team);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load payment details.');
    } finally {
      setLoadingShot(false);
    }
  };

  const notifyPlayer = async (recipientUid: string, title: string, message: string) => {
    try {
      await setDoc(doc(db, 'notifications', makeSafeId('notif')), {
        recipientUid,
        recipientRole: 'player',
        title: title.slice(0, 140),
        message: message.slice(0, 750),
        category: 'Payment',
        read: false,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('Notification send failed:', err);
    }
  };

  const executeApprove = async (sub: PaymentSubmission) => {
    if (!user) return;
    setBusyId(sub.id);
    setNotice('');
    setError('');
    const now = new Date().toISOString();
    const adminEmail = profile?.email || user.email || 'admin';

    try {
      await updateDoc(doc(db, 'paymentSubmissions', sub.id), {
        status: 'Approved',
        adminStatus: 'Approved',
        verifiedBy: user.uid,
        verifiedByEmail: adminEmail,
        verifiedAt: now,
        updatedAt: now,
      });

      if (sub.registrationId) {
        const regRef = doc(db, 'tournamentRegistrations', sub.registrationId);
        const regSnap = await getDoc(regRef);
        if (regSnap.exists()) {
          const reg = regSnap.data() as TournamentRegistration;
          const wasConfirmed =
            reg.approvalStatus === 'Confirmed' ||
            reg.approvalStatus === 'Approved' ||
            reg.approvalStatus === 'Registration Confirmed';
          await updateDoc(regRef, {
            paymentMethod: 'qr',
            paymentStatus: 'Approved',
            approvalStatus: 'Registration Confirmed',
            submissionId: sub.id,
            updatedAt: now,
          });
          if (!wasConfirmed && sub.tournamentId) {
            try {
              await updateDoc(doc(db, 'tournaments', sub.tournamentId), {
                registeredCount: increment(1),
                updatedAt: now,
              });
            } catch (cntErr) {
              console.warn('Could not increment registeredCount:', cntErr);
            }
          }
        }
      }

      const payId = sub.paymentId || makeSafeId('pay');
      const payRef = doc(db, 'payments', payId);
      const paySnap = await getDoc(payRef);
      if (paySnap.exists()) {
        await updateDoc(payRef, {
          status: 'Approved',
          verified: true,
          channel: 'qr',
          utrNumber: sub.utrNumber,
          submissionId: sub.id,
        });
      } else {
        await setDoc(payRef, {
          transactionId: sub.utrNumber,
          registrationId: sub.registrationId || '',
          submissionId: sub.id,
          tournamentId: sub.tournamentId,
          tournamentName: sub.tournamentName,
          teamId: sub.teamId,
          teamName: sub.teamName,
          payerUid: sub.userId,
          payerName: sub.playerName,
          amount: sub.amount,
          currency: 'INR',
          method: 'UPI QR',
          channel: 'qr',
          utrNumber: sub.utrNumber,
          status: 'Approved',
          verified: true,
          createdAt: now,
        });
      }

      await notifyPlayer(
        sub.userId,
        `Payment Approved — ${sub.tournamentName}`,
        `Your QR payment (${sub.submissionCode}, UTR ${sub.utrNumber}, ${formatINR(sub.amount)}) has been approved. Your squad "${sub.teamName}" registration is now CONFIRMED.`,
      );

      await logAdminAction(
        'APPROVE_QR_PAYMENT',
        'paymentSubmission',
        `Approved QR payment ${sub.submissionCode} (${formatINR(sub.amount)}, UTR ${sub.utrNumber}) for ${sub.teamName} — ${sub.tournamentName}`,
        sub.id,
      );

      setNotice(`Payment ${sub.submissionCode} approved. Registration confirmed for ${sub.teamName}.`);
      setApproveTarget(null);
      setViewing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? `Approval failed: ${err.message}` : 'Failed to approve payment.');
    } finally {
      setBusyId(null);
    }
  };

  const executeReasonAction = async (reason: string) => {
    if (!actionModal || !user) return;
    const { sub, mode } = actionModal;
    setBusyId(sub.id);
    setNotice('');
    setError('');
    const now = new Date().toISOString();
    const adminEmail = profile?.email || user.email || 'admin';
    const nextStatus: PaymentSubmissionStatus =
      mode === 'reject' ? 'Rejected' : 'Resubmission Required';

    try {
      await updateDoc(doc(db, 'paymentSubmissions', sub.id), {
        status: nextStatus,
        adminStatus: mode === 'reject' ? 'Rejected' : 'Resubmission Required',
        ...(mode === 'reject'
          ? { rejectionReason: reason.slice(0, 500) }
          : { resubmissionNote: reason.slice(0, 500) }),
        verifiedBy: user.uid,
        verifiedByEmail: adminEmail,
        verifiedAt: now,
        updatedAt: now,
      });

      if (sub.registrationId) {
        const regRef = doc(db, 'tournamentRegistrations', sub.registrationId);
        const regSnap = await getDoc(regRef);
        if (regSnap.exists()) {
          await updateDoc(regRef, {
            paymentStatus: nextStatus,
            approvalStatus: mode === 'reject' ? 'Payment Rejected' : 'Payment Pending Verification',
            ...(mode === 'reject' ? { rejectionReason: reason.slice(0, 500) } : {}),
            updatedAt: now,
          });
        }
      }

      if (sub.paymentId) {
        const payRef = doc(db, 'payments', sub.paymentId);
        const paySnap = await getDoc(payRef);
        if (paySnap.exists()) {
          await updateDoc(payRef, { status: nextStatus, verified: false });
        }
      }

      await notifyPlayer(
        sub.userId,
        mode === 'reject'
          ? `Payment Rejected — ${sub.tournamentName}`
          : `Resubmission Requested — ${sub.tournamentName}`,
        mode === 'reject'
          ? `Your payment proof (${sub.submissionCode}) was rejected. Reason: ${reason}. You can upload a corrected proof in Payment Screenshot Upload.`
          : `Please resubmit your payment proof (${sub.submissionCode}). Admin note: ${reason}.`,
      );

      await logAdminAction(
        mode === 'reject' ? 'REJECT_QR_PAYMENT' : 'REQUEST_QR_RESUBMISSION',
        'paymentSubmission',
        `${nextStatus} for ${sub.submissionCode} (${sub.teamName}): ${reason}`,
        sub.id,
      );

      setNotice(`${sub.submissionCode} marked as ${nextStatus}.`);
      setActionModal(null);
      setViewing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? `Action failed: ${err.message}` : 'Unable to update payment submission.');
    } finally {
      setBusyId(null);
    }
  };

  const statusColor = (status: string) => {
    if (status === 'Approved') return 'text-[#4ADE80]';
    if (status === 'Rejected' || status === 'UTR Mismatched') return 'text-[#EF4444]';
    if (status === 'Resubmission Required' || status === 'Amount Mismatch') return 'text-[#FB923C]';
    if (status === 'Manual Review') return 'text-[#38BDF8]';
    return 'text-[#F5B82E]';
  };

  return (
    <AdminLayout title="QR Payment Verification">
      <div className="space-y-6">
        {notice && (
          <div className="p-3.5 rounded-lg bg-[#16A34A]/15 border border-[#4ADE80]/30 text-sm text-[#BBF7D0]">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/35 text-sm text-[#FCA5A5]">
            {error}
          </div>
        )}

        {/* KPI Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-4">
            <div className="text-[11px] text-[#A1A1AA]">Pending / Review</div>
            <div className="font-display text-3xl font-bold text-[#F5B82E] tabular-nums">{counts.pending}</div>
          </div>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-4">
            <div className="text-[11px] text-[#A1A1AA]">UTR Matched</div>
            <div className="font-display text-3xl font-bold text-[#4ADE80] tabular-nums">{counts.matched}</div>
          </div>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-4">
            <div className="text-[11px] text-[#A1A1AA]">UTR Mismatched</div>
            <div className="font-display text-3xl font-bold text-[#EF4444] tabular-nums">{counts.mismatched}</div>
          </div>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-4">
            <div className="text-[11px] text-[#A1A1AA]">Amount Mismatch</div>
            <div className="font-display text-3xl font-bold text-[#FB923C] tabular-nums">{counts.amountMismatch}</div>
          </div>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-4">
            <div className="text-[11px] text-[#A1A1AA]">Approved</div>
            <div className="font-display text-3xl font-bold text-[#4ADE80] tabular-nums">{counts.approved}</div>
          </div>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-4">
            <div className="text-[11px] text-[#A1A1AA]">Rejected</div>
            <div className="font-display text-3xl font-bold text-[#EF4444] tabular-nums">{counts.rejected}</div>
          </div>
        </div>

        {/* Filters + Search + Refresh */}
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  filter === tab
                    ? 'bg-[#F5B82E] border-[#F5B82E] text-[#08080A]'
                    : 'bg-[#111114] border-[#27272F] text-[#A1A1AA] hover:text-[#F5F5F7]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search submission ID, UTR, OCR UTR, player, team, tournament..."
              className="flex-1 min-w-[240px] px-3.5 py-2 bg-[#111114] border border-[#27272F] rounded-lg text-sm"
            />
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] rounded-lg text-xs font-semibold"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#F5B82E] ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-[#A1A1AA]">
                <th className="py-3 px-3 text-left">Submission ID</th>
                <th className="py-3 px-3 text-left">Reg ID</th>
                <th className="py-3 px-3 text-left">Player / Team</th>
                <th className="py-3 px-3 text-left">Tournament</th>
                <th className="py-3 px-3 text-right">Fee</th>
                <th className="py-3 px-3 text-right">Paid</th>
                <th className="py-3 px-3 text-left">Entered UTR</th>
                <th className="py-3 px-3 text-left">OCR UTR</th>
                <th className="py-3 px-3 text-center">Conf.</th>
                <th className="py-3 px-3 text-center">Proof</th>
                <th className="py-3 px-3 text-left">Status</th>
                <th className="py-3 px-3 text-left">Admin</th>
                <th className="py-3 px-3 text-left">Date</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={14} className="py-10 text-center text-[#71717A]">Loading payment submissions...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-10 text-center text-[#71717A]">
                    No payment submissions match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((sub) => (
                  <tr key={sub.id} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                    <td className="py-3 px-3 font-mono text-[#F5B82E] whitespace-nowrap">{sub.submissionCode}</td>
                    <td className="py-3 px-3 font-mono text-[#71717A] whitespace-nowrap">
                      {sub.registrationId ? sub.registrationId.slice(0, 12) : '—'}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-semibold text-[#F5F5F7]">{sub.teamName}</div>
                      <div className="text-[11px] text-[#71717A]">{sub.playerName}</div>
                    </td>
                    <td className="py-3 px-3 text-[#A1A1AA] max-w-[140px] truncate">{sub.tournamentName}</td>
                    <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                      {sub.expectedAmount !== undefined ? formatINR(sub.expectedAmount) : '—'}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono font-bold whitespace-nowrap ${
                        sub.amountMatch === false ? 'text-[#FB923C]' : 'text-[#F5F5F7]'
                      }`}
                    >
                      {formatINR(sub.amount)}
                    </td>
                    <td className="py-3 px-3 font-mono text-[#D4D4D8] whitespace-nowrap">{sub.utrNumber}</td>
                    <td className="py-3 px-3 font-mono whitespace-nowrap">
                      {sub.extractedUtr ? (
                        <span
                          className={
                            sub.utrMatchStatus === 'MATCH'
                              ? 'text-[#4ADE80]'
                              : sub.utrMatchStatus === 'MISMATCH'
                                ? 'text-[#EF4444]'
                                : 'text-[#FB923C]'
                          }
                        >
                          {sub.extractedUtr}
                        </span>
                      ) : (
                        <span className="text-[#71717A]">Unreadable</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-[#A1A1AA]">
                      {sub.ocrConfidenceScore !== undefined ? `${sub.ocrConfidenceScore}%` : '—'}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => void openViewer(sub)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#17171C] border border-[#27272F] rounded hover:border-[#F5B82E]"
                      >
                        <Eye className="w-3 h-3 text-[#F5B82E]" /> View
                      </button>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className={`font-semibold ${statusColor(sub.status)}`}>{sub.status}</span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-[#A1A1AA]">
                      {sub.adminStatus || (sub.status === 'Approved' ? 'Approved' : sub.status === 'Rejected' ? 'Rejected' : 'Pending')}
                    </td>
                    <td className="py-3 px-3 text-[#71717A] whitespace-nowrap">{formatDate(sub.createdAt)}</td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      {sub.status !== 'Approved' && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyId === sub.id}
                            onClick={() => setApproveTarget(sub)}
                            title="Approve Payment"
                            className="p-1.5 rounded bg-[#16A34A]/15 text-[#4ADE80] hover:bg-[#16A34A]/25 disabled:opacity-40"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === sub.id}
                            onClick={() => setActionModal({ sub, mode: 'resubmit' })}
                            title="Request Resubmission"
                            className="p-1.5 rounded bg-[#FB923C]/15 text-[#FB923C] hover:bg-[#FB923C]/25 disabled:opacity-40"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === sub.id}
                            onClick={() => setActionModal({ sub, mode: 'reject' })}
                            title="Reject Payment"
                            className="p-1.5 rounded bg-[#DC2626]/15 text-[#EF4444] hover:bg-[#DC2626]/25 disabled:opacity-40"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Screenshot & OCR Comparison Modal */}
      {viewing && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#27272F] flex items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">
                  Verify Payment · {viewing.submissionCode}
                </h3>
                <div className="text-xs text-[#A1A1AA]">
                  {viewing.teamName} · {viewing.tournamentName} · {formatINR(viewing.amount)}
                </div>
              </div>
              <button type="button" onClick={() => setViewing(null)} className="p-1.5 text-[#A1A1AA] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 overflow-y-auto">
              <div className="lg:col-span-2 bg-[#08080A] p-4 flex flex-col min-h-[360px]">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#1E1E25] mb-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#17171C] border border-[#27272F] rounded hover:border-[#F5B82E]"
                    >
                      <ZoomOut className="w-3.5 h-3.5" /> Zoom Out
                    </button>
                    <span className="text-xs font-mono text-[#A1A1AA] px-2">{Math.round(zoom * 100)}%</span>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#17171C] border border-[#27272F] rounded hover:border-[#F5B82E]"
                    >
                      <ZoomIn className="w-3.5 h-3.5" /> Zoom In
                    </button>
                  </div>
                  {screenshot && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadDataUrl(
                          screenshot.imageDataUrl,
                          screenshot.fileName || `${viewing.submissionCode}.png`,
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1 text-xs bg-[#F5B82E] text-[#08080A] font-semibold rounded"
                    >
                      <Download className="w-3.5 h-3.5" /> Download Proof
                    </button>
                  )}
                </div>

                <div className="flex-1 overflow-auto flex items-center justify-center">
                  {loadingShot ? (
                    <div className="text-sm text-[#71717A]">Loading screenshot &amp; registration records...</div>
                  ) : screenshot ? (
                    <img
                      src={screenshot.imageDataUrl}
                      alt={`Payment proof ${viewing.submissionCode}`}
                      className="object-contain rounded transition-transform origin-top-left"
                      style={{ transform: `scale(${zoom})`, maxHeight: '62vh' }}
                    />
                  ) : (
                    <div className="text-sm text-[#FCA5A5]">Screenshot not found for this submission.</div>
                  )}
                </div>
              </div>

              {/* Right Panel: OCR Comparison + Player/Team/Reg Details */}
              <div className="p-5 border-t lg:border-t-0 lg:border-l border-[#27272F] flex flex-col justify-between gap-4 text-xs">
                <div className="space-y-4">
                  {/* Side-by-side UTR Comparison */}
                  <div className="bg-[#08080A] border border-[#27272F] rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#F5F5F7] inline-flex items-center gap-1.5">
                        {viewing.utrMatchStatus === 'MATCH' ? (
                          <ShieldCheck className="w-4 h-4 text-[#4ADE80]" />
                        ) : (
                          <ShieldAlert className="w-4 h-4 text-[#FB923C]" />
                        )}
                        OCR UTR Comparison
                      </span>
                      <span className="font-mono text-[11px] text-[#A1A1AA]">
                        {viewing.ocrConfidenceScore !== undefined ? `${viewing.ocrConfidenceScore}%` : 'N/A'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#1E1E25]">
                      <div>
                        <div className="text-[10px] text-[#71717A]">Entered UTR</div>
                        <div className="font-mono text-[#F5F5F7] break-all">{viewing.utrNumber}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#71717A]">Extracted UTR</div>
                        <div
                          className={`font-mono break-all ${
                            viewing.utrMatchStatus === 'MATCH'
                              ? 'text-[#4ADE80]'
                              : viewing.utrMatchStatus === 'MISMATCH'
                                ? 'text-[#EF4444]'
                                : 'text-[#FB923C]'
                          }`}
                        >
                          {viewing.extractedUtr || 'Unreadable'}
                        </div>
                      </div>
                    </div>
                    {viewing.ocrNotes && (
                      <p className="text-[11px] text-[#A1A1AA] leading-relaxed">{viewing.ocrNotes}</p>
                    )}
                  </div>

                  {/* Amount & Date */}
                  <div className="grid grid-cols-2 gap-2 bg-[#08080A] border border-[#27272F] rounded-lg p-3">
                    <div>
                      <div className="text-[#71717A]">Expected Fee</div>
                      <div className="font-mono font-bold text-[#F5F5F7]">
                        {viewing.expectedAmount !== undefined ? formatINR(viewing.expectedAmount) : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#71717A]">Submitted</div>
                      <div className={`font-mono font-bold ${viewing.amountMatch === false ? 'text-[#FB923C]' : 'text-[#F5B82E]'}`}>
                        {formatINR(viewing.amount)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#71717A]">Payment Date</div>
                      <div className="text-[#D4D4D8]">{formatDate(viewing.paymentDate)}</div>
                    </div>
                    <div>
                      <div className="text-[#71717A]">Payment Time</div>
                      <div className="text-[#D4D4D8]">{viewing.paymentTime}</div>
                    </div>
                  </div>

                  {/* Player, Team, Registration */}
                  <div className="space-y-1.5 text-[11px] bg-[#0C0C0F] border border-[#1E1E25] rounded-lg p-3">
                    <div><span className="text-[#71717A]">Player:</span> <strong className="text-[#F5F5F7]">{viewing.playerName}</strong> ({viewing.playerEmail || '—'})</div>
                    <div><span className="text-[#71717A]">Team:</span> <strong className="text-[#F5F5F7]">{viewing.teamName}</strong> {linkedTeam ? `(${linkedTeam.teamCode})` : ''}</div>
                    {linkedReg && (
                      <div><span className="text-[#71717A]">Registration:</span> <span className="font-mono text-[#F5B82E]">{linkedReg.registrationCode}</span> · {linkedReg.approvalStatus}</div>
                    )}
                    <div><span className="text-[#71717A]">Status:</span> <span className={`font-semibold ${statusColor(viewing.status)}`}>{viewing.status}</span></div>
                    {viewing.verifiedByEmail && (
                      <div className="text-[#71717A] pt-1">
                        Last reviewed by {viewing.verifiedByEmail} · {viewing.verifiedAt ? formatDate(viewing.verifiedAt) : ''}
                      </div>
                    )}
                  </div>

                  {viewing.rejectionReason && (
                    <div className="p-2.5 rounded-lg bg-[#DC2626]/10 border border-[#DC2626]/30 text-[#FCA5A5] text-[11px]">
                      Rejection Reason: {viewing.rejectionReason}
                    </div>
                  )}
                </div>

                {viewing.status !== 'Approved' && (
                  <div className="space-y-2 pt-3 border-t border-[#27272F]">
                    <button
                      type="button"
                      disabled={busyId === viewing.id}
                      onClick={() => setApproveTarget(viewing)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#16A34A] text-white font-semibold text-sm rounded-lg hover:bg-[#15803D] disabled:opacity-45"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Approve Payment &amp; Confirm Team
                    </button>
                    <button
                      type="button"
                      disabled={busyId === viewing.id}
                      onClick={() => setActionModal({ sub: viewing, mode: 'resubmit' })}
                      className="w-full inline-flex items-center justify-center gap-2 py-2 bg-[#FB923C]/15 border border-[#FB923C]/40 text-[#FED7AA] font-semibold rounded-lg"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Request Resubmission
                    </button>
                    <button
                      type="button"
                      disabled={busyId === viewing.id}
                      onClick={() => setActionModal({ sub: viewing, mode: 'reject' })}
                      className="w-full inline-flex items-center justify-center gap-2 py-2 bg-[#DC2626]/15 border border-[#DC2626]/40 text-[#FCA5A5] font-semibold rounded-lg"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Reject Payment
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Approve Confirmation Modal */}
      <ConfirmModal
        open={Boolean(approveTarget)}
        title="Approve Payment & Confirm Registration?"
        message={
          approveTarget
            ? `Confirm you have verified receipt of ${formatINR(approveTarget.amount)} (UTR: ${approveTarget.utrNumber}) for squad "${approveTarget.teamName}" in ${approveTarget.tournamentName}.`
            : ''
        }
        confirmLabel="Approve Payment"
        tone="gold"
        busy={Boolean(approveTarget && busyId === approveTarget.id)}
        onConfirm={() => {
          if (approveTarget) return executeApprove(approveTarget);
        }}
        onCancel={() => setApproveTarget(null)}
      />

      {/* Reject / Request Resubmission Modal */}
      <ConfirmModal
        open={Boolean(actionModal)}
        title={actionModal?.mode === 'reject' ? 'Reject Payment Proof' : 'Request Resubmission'}
        message={
          actionModal
            ? `${actionModal.sub.submissionCode} · ${actionModal.sub.teamName} · ${formatINR(actionModal.sub.amount)}`
            : ''
        }
        confirmLabel={actionModal?.mode === 'reject' ? 'Confirm Reject' : 'Send Resubmission Request'}
        tone={actionModal?.mode === 'reject' ? 'danger' : 'warning'}
        requireReason
        reasonLabel={actionModal?.mode === 'reject' ? 'Rejection Reason (required)' : 'Resubmission Instruction (required)'}
        reasonPlaceholder={
          actionModal?.mode === 'reject'
            ? 'e.g. UTR not found in bank statement, wrong amount received...'
            : 'e.g. Screenshot is blurry or cropped. Please upload full receipt showing UTR.'
        }
        busy={Boolean(actionModal && busyId === actionModal.sub.id)}
        onConfirm={(reason) => executeReasonAction(reason)}
        onCancel={() => setActionModal(null)}
      />
    </AdminLayout>
  );
}
