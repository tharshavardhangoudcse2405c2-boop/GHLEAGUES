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
  RotateCcw,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../context/AuthContext';
import { logAdminAction } from '../../lib/adminAudit';
import { db, makeSafeId } from '../../lib/firebase';
import { downloadDataUrl } from '../../lib/media';
import { formatDate, formatINR } from '../../lib/scoring';
import type {
  PaymentScreenshot,
  PaymentSubmission,
  PaymentSubmissionStatus,
  TournamentRegistration,
} from '../../lib/types';

const STATUS_TABS: Array<'All' | PaymentSubmissionStatus> = [
  'All',
  'Pending Verification',
  'Approved',
  'Rejected',
  'Resubmission Required',
];

export function AdminQrPaymentsPage() {
  const { user, profile } = useAuth();
  const [submissions, setSubmissions] = useState<PaymentSubmission[]>([]);
  const [statusFilter, setStatusFilter] = useState<'All' | PaymentSubmissionStatus>('All');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Screenshot viewer modal
  const [viewing, setViewing] = useState<PaymentSubmission | null>(null);
  const [screenshot, setScreenshot] = useState<PaymentScreenshot | null>(null);
  const [loadingShot, setLoadingShot] = useState(false);
  const [zoom, setZoom] = useState(1);

  // Action reason modal (reject or request resubmission)
  const [actionModal, setActionModal] = useState<{
    sub: PaymentSubmission;
    mode: 'reject' | 'resubmit';
  } | null>(null);
  const [reasonText, setReasonText] = useState('');

  const load = async () => {
    const snap = await getDocs(query(collection(db, 'paymentSubmissions'), limit(200)));
    const rows = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as PaymentSubmission)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    setSubmissions(rows);
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return submissions.filter((s) => {
      if (statusFilter !== 'All' && s.status !== statusFilter) return false;
      if (
        q &&
        !s.submissionCode.toLowerCase().includes(q) &&
        !s.utrNumber.toLowerCase().includes(q) &&
        !s.playerName.toLowerCase().includes(q) &&
        !s.teamName.toLowerCase().includes(q) &&
        !s.tournamentName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [submissions, statusFilter, search]);

  const counts = useMemo(
    () => ({
      pending: submissions.filter((s) => s.status === 'Pending Verification').length,
      approved: submissions.filter((s) => s.status === 'Approved').length,
      rejected: submissions.filter((s) => s.status === 'Rejected').length,
      resubmit: submissions.filter((s) => s.status === 'Resubmission Required').length,
    }),
    [submissions],
  );

  const openViewer = async (sub: PaymentSubmission) => {
    setViewing(sub);
    setScreenshot(null);
    setZoom(1);
    setLoadingShot(true);
    setError('');
    try {
      const snap = await getDoc(doc(db, 'paymentScreenshots', sub.id));
      if (snap.exists()) {
        setScreenshot(snap.data() as PaymentScreenshot);
      } else {
        setError('Screenshot document not found for this submission.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load payment screenshot.');
    } finally {
      setLoadingShot(false);
    }
  };

  const notifyPlayer = async (recipientUid: string, title: string, message: string) => {
    await setDoc(doc(db, 'notifications', makeSafeId('notif')), {
      recipientUid,
      title: title.slice(0, 140),
      message: message.slice(0, 600),
      category: 'Payment',
      read: false,
      createdAt: new Date().toISOString(),
    });
  };

  const handleApprove = async (sub: PaymentSubmission) => {
    if (!user) return;
    if (!window.confirm(`Approve payment ${sub.submissionCode} (${formatINR(sub.amount)}) for ${sub.teamName}?`)) {
      return;
    }
    setBusyId(sub.id);
    setNotice('');
    setError('');
    const now = new Date().toISOString();
    const adminEmail = profile?.email || user.email || 'admin';

    try {
      await updateDoc(doc(db, 'paymentSubmissions', sub.id), {
        status: 'Approved',
        verifiedBy: user.uid,
        verifiedByEmail: adminEmail,
        verifiedAt: now,
        updatedAt: now,
      });

      // Confirm registration & increment registeredCount if not already counted
      if (sub.registrationId) {
        const regRef = doc(db, 'tournamentRegistrations', sub.registrationId);
        const regSnap = await getDoc(regRef);
        if (regSnap.exists()) {
          const reg = regSnap.data() as TournamentRegistration;
          const wasConfirmed = reg.approvalStatus === 'Confirmed' || reg.approvalStatus === 'Approved';
          await updateDoc(regRef, {
            paymentMethod: 'qr',
            paymentStatus: 'Approved',
            approvalStatus: 'Confirmed',
            submissionId: sub.id,
          });
          if (!wasConfirmed) {
            await updateDoc(doc(db, 'tournaments', sub.tournamentId), {
              registeredCount: increment(1),
            });
          }
        }
      }

      // Ensure ledger payment row is Approved & verified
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
        `Your QR payment (${sub.submissionCode}, UTR ${sub.utrNumber}, ${formatINR(sub.amount)}) has been approved. Your squad "${sub.teamName}" is confirmed.`,
      );

      await logAdminAction(
        'APPROVE_QR_PAYMENT',
        'paymentSubmission',
        `Approved QR payment ${sub.submissionCode} (${formatINR(sub.amount)}) for ${sub.teamName} — ${sub.tournamentName}`,
        sub.id,
      );

      setNotice(`Approved ${sub.submissionCode}. Registration confirmed for ${sub.teamName}.`);
      setViewing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve payment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReasonAction = async () => {
    if (!actionModal || !user) return;
    const trimmed = reasonText.trim();
    if (trimmed.length < 3) {
      setError('Please enter a clear reason or instruction (at least 3 characters).');
      return;
    }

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
        ...(mode === 'reject'
          ? { rejectionReason: trimmed.slice(0, 500) }
          : { resubmissionNote: trimmed.slice(0, 500) }),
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
            approvalStatus: mode === 'reject' ? 'Rejected' : 'Pending',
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
          ? `Your payment proof (${sub.submissionCode}) was rejected. Reason: ${trimmed}. You can upload a new proof in Payment Screenshot Upload.`
          : `Please resubmit your payment proof (${sub.submissionCode}). Admin note: ${trimmed}.`,
      );

      await logAdminAction(
        mode === 'reject' ? 'REJECT_QR_PAYMENT' : 'REQUEST_QR_RESUBMISSION',
        'paymentSubmission',
        `${nextStatus} for ${sub.submissionCode} (${sub.teamName}): ${trimmed}`,
        sub.id,
      );

      setNotice(`${sub.submissionCode} marked as ${nextStatus}.`);
      setActionModal(null);
      setReasonText('');
      setViewing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update submission.');
    } finally {
      setBusyId(null);
    }
  };

  const statusColor = (status: PaymentSubmissionStatus) => {
    switch (status) {
      case 'Approved':
        return 'text-[#4ADE80]';
      case 'Rejected':
        return 'text-[#EF4444]';
      case 'Resubmission Required':
        return 'text-[#FB923C]';
      default:
        return 'text-[#F5B82E]';
    }
  };

  return (
    <AdminLayout title="QR Payment Verification">
      <div className="space-y-6">
        {notice && (
          <div className="p-3 rounded-lg bg-[#16A34A]/15 border border-[#4ADE80]/30 text-sm text-[#BBF7D0]">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/30 text-sm text-[#FCA5A5]">
            {error}
          </div>
        )}

        {/* Summary Counters */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
            <div className="text-xs text-[#A1A1AA]">Pending Verification</div>
            <div className="font-display text-3xl font-bold text-[#F5B82E] tabular-nums">{counts.pending}</div>
          </div>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
            <div className="text-xs text-[#A1A1AA]">Approved QR Payments</div>
            <div className="font-display text-3xl font-bold text-[#4ADE80] tabular-nums">{counts.approved}</div>
          </div>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
            <div className="text-xs text-[#A1A1AA]">Resubmission Requested</div>
            <div className="font-display text-3xl font-bold text-[#FB923C] tabular-nums">{counts.resubmit}</div>
          </div>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
            <div className="text-xs text-[#A1A1AA]">Rejected</div>
            <div className="font-display text-3xl font-bold text-[#EF4444] tabular-nums">{counts.rejected}</div>
          </div>
        </div>

        {/* Filter Tabs & Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  statusFilter === tab
                    ? 'bg-[#F5B82E] border-[#F5B82E] text-[#08080A]'
                    : 'bg-[#111114] border-[#27272F] text-[#A1A1AA] hover:text-[#F5F5F7]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search UTR, player, team, ID..."
            className="px-3.5 py-2 bg-[#111114] border border-[#27272F] rounded-lg text-sm md:w-72"
          />
        </div>

        {/* Submissions Table */}
        <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                <th className="py-3 px-4 text-left">Submission ID</th>
                <th className="py-3 px-4 text-left">Player</th>
                <th className="py-3 px-4 text-left">Team</th>
                <th className="py-3 px-4 text-left">Tournament</th>
                <th className="py-3 px-3 text-right">Amount</th>
                <th className="py-3 px-4 text-left">UTR</th>
                <th className="py-3 px-4 text-left">Payment Date</th>
                <th className="py-3 px-3 text-center">Proof</th>
                <th className="py-3 px-4 text-left">Submitted</th>
                <th className="py-3 px-4 text-left">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-[#71717A]">
                    No QR payment submissions match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((sub) => (
                  <tr key={sub.id} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                    <td className="py-3 px-4 font-mono text-xs text-[#F5B82E] whitespace-nowrap">
                      {sub.submissionCode}
                    </td>
                    <td className="py-3 px-4 text-[#F5F5F7] whitespace-nowrap">{sub.playerName}</td>
                    <td className="py-3 px-4 font-semibold text-[#F5F5F7] whitespace-nowrap">{sub.teamName}</td>
                    <td className="py-3 px-4 text-[#A1A1AA] max-w-[180px] truncate">{sub.tournamentName}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatINR(sub.amount)}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#D4D4D8] whitespace-nowrap">
                      {sub.utrNumber}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#A1A1AA] whitespace-nowrap">
                      {formatDate(sub.paymentDate)} {sub.paymentTime}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => openViewer(sub)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#17171C] border border-[#27272F] rounded hover:border-[#F5B82E] whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#F5B82E]" /> View
                      </button>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#71717A] whitespace-nowrap">
                      {formatDate(sub.createdAt)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`text-xs font-semibold ${statusColor(sub.status)}`}>{sub.status}</span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {sub.status !== 'Approved' && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === sub.id}
                            onClick={() => handleApprove(sub)}
                            title="Approve Payment"
                            className="p-1.5 rounded bg-[#16A34A]/15 text-[#4ADE80] hover:bg-[#16A34A]/25 disabled:opacity-40"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === sub.id}
                            onClick={() => {
                              setActionModal({ sub, mode: 'resubmit' });
                              setReasonText('');
                            }}
                            title="Request Resubmission"
                            className="p-1.5 rounded bg-[#FB923C]/15 text-[#FB923C] hover:bg-[#FB923C]/25 disabled:opacity-40"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === sub.id}
                            onClick={() => {
                              setActionModal({ sub, mode: 'reject' });
                              setReasonText('');
                            }}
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

      {/* Screenshot Viewer Modal with Zoom & Actions */}
      {viewing && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#27272F] flex items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">
                  Verify Screenshot · {viewing.submissionCode}
                </h3>
                <div className="text-xs text-[#A1A1AA] font-mono">
                  UTR: {viewing.utrNumber} · {formatINR(viewing.amount)}
                </div>
              </div>
              <button type="button" onClick={() => setViewing(null)} className="p-1.5 text-[#A1A1AA] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 overflow-y-auto">
              <div className="lg:col-span-2 bg-[#08080A] p-4 flex flex-col min-h-[320px]">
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
                      <Download className="w-3.5 h-3.5" /> Download
                    </button>
                  )}
                </div>

                <div className="flex-1 overflow-auto flex items-center justify-center">
                  {loadingShot ? (
                    <div className="text-sm text-[#71717A]">Loading screenshot securely...</div>
                  ) : screenshot ? (
                    <img
                      src={screenshot.imageDataUrl}
                      alt={`Proof ${viewing.submissionCode}`}
                      className="object-contain rounded transition-transform origin-top-left"
                      style={{ transform: `scale(${zoom})`, maxHeight: '62vh' }}
                    />
                  ) : (
                    <div className="text-sm text-[#FCA5A5]">No screenshot available.</div>
                  )}
                </div>
              </div>

              {/* Side-by-side Verification Details */}
              <div className="p-5 border-t lg:border-t-0 lg:border-l border-[#27272F] flex flex-col justify-between gap-5">
                <div className="space-y-3 text-xs">
                  <div>
                    <div className="text-[#71717A]">Status</div>
                    <div className={`text-sm font-bold mt-0.5 ${statusColor(viewing.status)}`}>
                      {viewing.status}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#1E1E25]">
                    <div>
                      <div className="text-[#71717A]">Player</div>
                      <div className="text-[#F5F5F7] font-semibold mt-0.5">{viewing.playerName}</div>
                    </div>
                    <div>
                      <div className="text-[#71717A]">Team</div>
                      <div className="text-[#F5F5F7] font-semibold mt-0.5">{viewing.teamName}</div>
                    </div>
                  </div>
                  <div>
                    <div className="text-[#71717A]">Tournament</div>
                    <div className="text-[#F5F5F7] mt-0.5">{viewing.tournamentName}</div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#1E1E25]">
                    <div>
                      <div className="text-[#71717A]">Amount Claimed</div>
                      <div className="font-mono text-base font-bold text-[#F5B82E] mt-0.5">
                        {formatINR(viewing.amount)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#71717A]">Payment Date</div>
                      <div className="text-[#D4D4D8] mt-0.5">
                        {formatDate(viewing.paymentDate)} {viewing.paymentTime}
                      </div>
                    </div>
                  </div>
                  <div className="bg-[#08080A] border border-[#27272F] rounded-lg p-3">
                    <div className="text-[#71717A]">UTR / Transaction Reference</div>
                    <div className="font-mono text-sm text-[#F5F5F7] mt-1 break-all">{viewing.utrNumber}</div>
                  </div>
                  {viewing.rejectionReason && (
                    <div className="p-3 rounded-lg bg-[#DC2626]/10 border border-[#DC2626]/30 text-[#FCA5A5]">
                      Rejection Reason: {viewing.rejectionReason}
                    </div>
                  )}
                  {viewing.resubmissionNote && (
                    <div className="p-3 rounded-lg bg-[#FB923C]/10 border border-[#FB923C]/30 text-[#FED7AA]">
                      Resubmission Note: {viewing.resubmissionNote}
                    </div>
                  )}
                  {viewing.verifiedByEmail && (
                    <div className="text-[11px] text-[#71717A]">
                      Reviewed by {viewing.verifiedByEmail} · {viewing.verifiedAt ? formatDate(viewing.verifiedAt) : ''}
                    </div>
                  )}
                </div>

                {viewing.status !== 'Approved' && (
                  <div className="space-y-2 pt-4 border-t border-[#27272F]">
                    <button
                      type="button"
                      disabled={busyId === viewing.id}
                      onClick={() => handleApprove(viewing)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#16A34A] text-white font-semibold text-sm rounded-lg hover:bg-[#15803D] disabled:opacity-45"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Approve Payment
                    </button>
                    <button
                      type="button"
                      disabled={busyId === viewing.id}
                      onClick={() => {
                        setActionModal({ sub: viewing, mode: 'resubmit' });
                        setReasonText('');
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#FB923C]/15 border border-[#FB923C]/40 text-[#FED7AA] font-semibold text-xs rounded-lg hover:bg-[#FB923C]/25"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Request Resubmission
                    </button>
                    <button
                      type="button"
                      disabled={busyId === viewing.id}
                      onClick={() => {
                        setActionModal({ sub: viewing, mode: 'reject' });
                        setReasonText('');
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#DC2626]/15 border border-[#DC2626]/40 text-[#FCA5A5] font-semibold text-xs rounded-lg hover:bg-[#DC2626]/25"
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

      {/* Reject / Request Resubmission Modal */}
      {actionModal && (
        <div className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">
              {actionModal.mode === 'reject' ? 'Reject Payment Proof' : 'Request Resubmission'}
            </h3>
            <p className="text-xs text-[#A1A1AA]">
              {actionModal.sub.submissionCode} · {actionModal.sub.teamName} · {formatINR(actionModal.sub.amount)}
            </p>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">
                {actionModal.mode === 'reject' ? 'Rejection Reason (required)' : 'Resubmission Instruction (required)'}
              </label>
              <textarea
                rows={3}
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder={
                  actionModal.mode === 'reject'
                    ? 'e.g. UTR not found in bank statement, amount mismatch...'
                    : 'e.g. Screenshot is cropped, please upload full receipt showing UTR and timestamp.'
                }
                className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
              />
            </div>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-4 py-2 text-xs border border-[#27272F] rounded-lg text-[#D4D4D8]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === actionModal.sub.id}
                onClick={handleConfirmReasonAction}
                className={`px-4 py-2 text-xs font-semibold rounded-lg disabled:opacity-45 ${
                  actionModal.mode === 'reject'
                    ? 'bg-[#DC2626] text-white'
                    : 'bg-[#F5B82E] text-[#08080A]'
                }`}
              >
                {actionModal.mode === 'reject' ? 'Confirm Reject' : 'Send Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
