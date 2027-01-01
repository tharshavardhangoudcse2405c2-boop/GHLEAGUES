import { collection, doc, getDocs, limit, query, setDoc, updateDoc } from 'firebase/firestore';
import { AlertCircle, Ban, CheckCircle2, Download, Pencil, QrCode, RefreshCw, Trophy, X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AdminLayout } from '../../components/AdminLayout';
import { ConfirmModal } from '../../components/ConfirmModal';
import { logAdminAction } from '../../lib/adminAudit';
import { db, makeSafeId } from '../../lib/firebase';
import { exportRowsToCSV, exportRowsToExcel, exportTableToPDF, formatDate, formatINR } from '../../lib/scoring';
import type { Payment, Prize, PrizeStatus, Team, Tournament } from '../../lib/types';

export function AdminPaymentsAndPrizesPage({ tab = 'payments' }: { tab?: 'payments' | 'prizes' }) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [refundTarget, setRefundTarget] = useState<Payment | null>(null);
  const [cancelPrizeTarget, setCancelPrizeTarget] = useState<Prize | null>(null);
  const [editPrize, setEditPrize] = useState<Prize | null>(null);
  const [editPrizeAmount, setEditPrizeAmount] = useState(0);
  const [editPrizeRef, setEditPrizeRef] = useState('');
  const [busy, setBusy] = useState(false);

  // Prize creation form
  const [pTourId, setPTourId] = useState('');
  const [pTeamId, setPTeamId] = useState('');
  const [pRank, setPRank] = useState(1);
  const [pAmount, setPAmount] = useState(3000);
  const [pRef, setPRef] = useState('');

  const load = async () => {
    const [paySnap, prSnap, tSnap, tmSnap] = await Promise.all([
      getDocs(query(collection(db, 'payments'), limit(200))),
      getDocs(query(collection(db, 'prizes'), limit(100))),
      getDocs(query(collection(db, 'tournaments'), limit(50))),
      getDocs(query(collection(db, 'teams'), limit(100))),
    ]);
    setPayments(
      paySnap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as Payment)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
    setPrizes(prSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Prize));
    const tList = tSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament);
    const tmList = tmSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team);
    setTournaments(tList);
    setTeams(tmList);
    if (!pTourId && tList.length) setPTourId(tList[0].id);
    if (!pTeamId && tmList.length) setPTeamId(tmList[0].id);
  };

  useEffect(() => {
    void load();
  }, []);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'All' && p.status !== statusFilter) return false;
      if (
        q &&
        !p.transactionId.toLowerCase().includes(q) &&
        !(p.utrNumber || '').toLowerCase().includes(q) &&
        !p.teamName.toLowerCase().includes(q) &&
        !p.tournamentName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [payments, search, statusFilter]);

  const totals = useMemo(() => {
    const approved = payments.filter((p) => p.status === 'Approved' || p.status === 'Successful');
    const pending = payments.filter((p) => p.status === 'Pending Verification' || p.status === 'Pending');
    const rejected = payments.filter((p) => p.status === 'Rejected' || p.status === 'Failed');
    const resubmission = payments.filter((p) => p.status === 'Resubmission Required');
    const refunded = payments.filter((p) => p.status === 'Refunded');

    const totalRevenue = approved.reduce((s, p) => s + p.amount, 0);
    const pendingAmount = pending.reduce((s, p) => s + p.amount, 0);
    const refundTotal = refunded.reduce((s, p) => s + p.amount, 0);

    return {
      totalRevenue,
      approvedCount: approved.length,
      pendingAmount,
      pendingCount: pending.length,
      resubmissionCount: resubmission.length,
      rejectedCount: rejected.length,
      refundTotal,
      refundCount: refunded.length,
    };
  }, [payments]);

  const tournamentRevenue = useMemo(() => {
    const map = new Map<
      string,
      {
        tournamentId: string;
        tournamentName: string;
        approved: number;
        approvedCount: number;
        pending: number;
        refunds: number;
      }
    >();
    payments.forEach((p) => {
      const existing = map.get(p.tournamentId) || {
        tournamentId: p.tournamentId,
        tournamentName: p.tournamentName,
        approved: 0,
        approvedCount: 0,
        pending: 0,
        refunds: 0,
      };
      if (p.status === 'Approved' || p.status === 'Successful') {
        existing.approved += p.amount;
        existing.approvedCount += 1;
      } else if (p.status === 'Pending Verification' || p.status === 'Pending') {
        existing.pending += p.amount;
      } else if (p.status === 'Refunded') {
        existing.refunds += p.amount;
      }
      map.set(p.tournamentId, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.approved - a.approved);
  }, [payments]);

  const confirmRefund = async (refInput: string) => {
    if (!refundTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    const refundId = refInput.trim().slice(0, 128) || `upi_ref_${Date.now()}`;
    try {
      await updateDoc(doc(db, 'payments', refundTarget.id), { status: 'Refunded', refundId });
      await logAdminAction(
        'REFUND_PAYMENT',
        'payment',
        `Recorded manual UPI refund of ${formatINR(refundTarget.amount)} to ${refundTarget.teamName} (Ref: ${refundId})`,
        refundTarget.id,
      );
      setNotice(`Manual UPI refund recorded (${refundId}).`);
      setRefundTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record refund.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddPrize = async (e: FormEvent) => {
    e.preventDefault();
    const tour = tournaments.find((t) => t.id === pTourId);
    const tm = teams.find((t) => t.id === pTeamId);
    if (!tour || !tm) return;
    setError('');
    setNotice('');
    try {
      const id = makeSafeId('prize');
      await setDoc(doc(db, 'prizes', id), {
        tournamentId: tour.id,
        tournamentName: tour.name,
        tournamentDate: tour.tournamentDate,
        rank: Number(pRank),
        teamId: tm.id,
        teamName: tm.name,
        amount: Math.max(0, Number(pAmount)),
        status: 'Pending',
        payoutReference: pRef.trim().slice(0, 128),
        published: true,
        updatedAt: new Date().toISOString(),
      });
      await logAdminAction(
        'PUBLISH_WINNER',
        'prize',
        `Published #${pRank} winner ${tm.name} (${formatINR(pAmount)}) for ${tour.name}`,
        id,
      );
      setNotice(`Published ${tm.name} as #${pRank} winner.`);
      setPRef('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish winner.');
    }
  };

  const handleSavePrizeEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editPrize) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await updateDoc(doc(db, 'prizes', editPrize.id), {
        amount: Math.max(0, Number(editPrizeAmount)),
        payoutReference: editPrizeRef.trim().slice(0, 128),
        updatedAt: new Date().toISOString(),
      });
      await logAdminAction('UPDATE_PRIZE', 'prize', `Updated prize for ${editPrize.teamName} to ${formatINR(editPrizeAmount)}`, editPrize.id);
      setNotice(`Updated prize record for ${editPrize.teamName}.`);
      setEditPrize(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update prize record.');
    } finally {
      setBusy(false);
    }
  };

  const confirmCancelPrize = async (reason: string) => {
    if (!cancelPrizeTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await updateDoc(doc(db, 'prizes', cancelPrizeTarget.id), {
        status: 'Cancelled',
        published: false,
        payoutReference: `CANCELLED: ${reason}`.slice(0, 128),
        updatedAt: new Date().toISOString(),
      });
      await logAdminAction('CANCEL_PRIZE', 'prize', `Cancelled prize for ${cancelPrizeTarget.teamName}: ${reason}`, cancelPrizeTarget.id);
      setNotice(`Cancelled prize record for ${cancelPrizeTarget.teamName}.`);
      setCancelPrizeTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel prize.');
    } finally {
      setBusy(false);
    }
  };

  const updatePrizeStatus = async (p: Prize, status: PrizeStatus) => {
    setError('');
    try {
      await updateDoc(doc(db, 'prizes', p.id), { status, updatedAt: new Date().toISOString() });
      await logAdminAction('UPDATE_PRIZE_STATUS', 'prize', `Updated ${p.teamName} prize payout status to ${status}`, p.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update prize status.');
    }
  };

  const statusColor = (status: Payment['status']) => {
    if (status === 'Approved' || status === 'Successful') return 'text-[#4ADE80]';
    if (status === 'Rejected' || status === 'Failed' || status === 'Refunded') return 'text-[#EF4444]';
    if (status === 'Resubmission Required') return 'text-[#FB923C]';
    return 'text-[#F5B82E]';
  };

  return (
    <AdminLayout title={tab === 'payments' ? 'Payment History & Revenue' : 'Prizes & Winners Management'}>
      <div className="space-y-6">
        {notice && (
          <div className="p-3.5 rounded-xl bg-[#16A34A]/15 border border-[#16A34A]/35 text-sm text-[#86EFAC] flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}</span>
            <button type="button" onClick={() => setNotice('')} className="p-1 opacity-75 hover:opacity-100"><X className="w-4 h-4" /></button>
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-sm text-[#FCA5A5] flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" /> {error}</span>
            <button type="button" onClick={() => setError('')} className="p-1 opacity-75 hover:opacity-100"><X className="w-4 h-4" /></button>
          </div>
        )}

        {tab === 'payments' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#A1A1AA]">
                Revenue ledger generated strictly from admin-approved manual UPI QR payments.
              </p>
              <Link
                to="/admin/qr-payments"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#F5B82E]/15 border border-[#F5B82E]/40 text-[#F5B82E] rounded-lg hover:bg-[#F5B82E]/25 whitespace-nowrap"
              >
                <QrCode className="w-3.5 h-3.5" /> Open QR Verification Queue ({totals.pendingCount})
              </Link>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
                <div className="text-xs text-[#A1A1AA]">Verified Revenue</div>
                <div className="font-display text-3xl font-bold text-[#F5B82E] tabular-nums">
                  {formatINR(totals.totalRevenue)}
                </div>
                <div className="text-[11px] text-[#71717A] mt-0.5 font-mono">{totals.approvedCount} approved</div>
              </div>
              <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
                <div className="text-xs text-[#A1A1AA]">Pending Verification</div>
                <div className="font-display text-2xl font-bold text-[#FDE68A] tabular-nums">
                  {formatINR(totals.pendingAmount)}
                </div>
                <div className="text-[11px] text-[#71717A] mt-0.5 font-mono">{totals.pendingCount} awaiting</div>
              </div>
              <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
                <div className="text-xs text-[#A1A1AA]">Resubmission Req.</div>
                <div className="font-display text-3xl font-bold text-[#FB923C] tabular-nums">
                  {totals.resubmissionCount}
                </div>
              </div>
              <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
                <div className="text-xs text-[#A1A1AA]">Rejected Payments</div>
                <div className="font-display text-3xl font-bold text-[#F5F5F7] tabular-nums">
                  {totals.rejectedCount}
                </div>
              </div>
              <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
                <div className="text-xs text-[#A1A1AA]">Manual Refunds</div>
                <div className="font-display text-2xl font-bold text-[#EF4444] tabular-nums">
                  {formatINR(totals.refundTotal)}
                </div>
                <div className="text-[11px] text-[#71717A] mt-0.5 font-mono">{totals.refundCount} refunded</div>
              </div>
            </div>

            {tournamentRevenue.length > 0 && (
              <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
                <div className="px-4 py-3 border-b border-[#27272F] bg-[#0C0C0F]">
                  <h3 className="font-display text-lg font-bold text-[#F5F5F7]">Tournament-Wise Revenue Report</h3>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#27272F] text-xs text-[#A1A1AA]">
                      <th className="py-2.5 px-4 text-left">Tournament</th>
                      <th className="py-2.5 px-3 text-center">Approved Teams</th>
                      <th className="py-2.5 px-3 text-right">Approved QR</th>
                      <th className="py-2.5 px-3 text-right">Pending QR</th>
                      <th className="py-2.5 px-3 text-right">Refunds</th>
                      <th className="py-2.5 px-4 text-right">Net Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tournamentRevenue.map((row) => (
                      <tr key={row.tournamentId} className="border-b border-[#1E1E25] last:border-b-0">
                        <td className="py-2.5 px-4 font-semibold text-[#F5F5F7]">{row.tournamentName}</td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums">{row.approvedCount}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#4ADE80]">
                          {formatINR(row.approved)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#FDE68A]">
                          {formatINR(row.pending)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#EF4444]">
                          {formatINR(row.refunds)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-[#F5B82E]">
                          {formatINR(row.approved - row.refunds)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search UTR, team, tournament..."
                  className="px-3.5 py-2 bg-[#111114] border border-[#27272F] rounded-lg text-sm"
                />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-2 bg-[#111114] border border-[#27272F] rounded-lg text-sm"
                >
                  <option value="All">All Statuses</option>
                  <option value="Approved">Approved</option>
                  <option value="Pending Verification">Pending Verification</option>
                  <option value="Resubmission Required">Resubmission Required</option>
                  <option value="Rejected">Rejected</option>
                  <option value="Refunded">Refunded</option>
                </select>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!filteredPayments.length}
                  onClick={() =>
                    exportRowsToCSV(
                      'gh-leagues-upi-payments.csv',
                      filteredPayments.map((p) => ({
                        UTR: p.utrNumber || p.transactionId,
                        Method: p.channel === 'free' ? 'Free Entry' : 'UPI QR',
                        Team: p.teamName,
                        Tournament: p.tournamentName,
                        AmountINR: p.amount,
                        Status: p.status,
                        RefundRef: p.refundId || '',
                        Date: p.createdAt,
                      })),
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#17171C] border border-[#27272F] rounded-lg disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
                <button
                  type="button"
                  disabled={!filteredPayments.length}
                  onClick={() =>
                    exportRowsToExcel(
                      'gh-leagues-upi-payments.xlsx',
                      'Payments',
                      filteredPayments.map((p) => ({
                        UTR: p.utrNumber || p.transactionId,
                        Method: p.channel === 'free' ? 'Free Entry' : 'UPI QR',
                        Team: p.teamName,
                        Tournament: p.tournamentName,
                        AmountINR: p.amount,
                        Status: p.status,
                        RefundRef: p.refundId || '',
                        Date: p.createdAt,
                      })),
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#17171C] border border-[#27272F] rounded-lg disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" /> Excel
                </button>
                <button
                  type="button"
                  disabled={!filteredPayments.length}
                  onClick={() =>
                    exportTableToPDF(
                      'gh-leagues-upi-revenue-report.pdf',
                      'GH LEAGUES — UPI QR Revenue Report',
                      ['UTR', 'Team', 'Tournament', 'Amount', 'Status', 'Date'],
                      filteredPayments.map((p) => [
                        p.utrNumber || p.transactionId,
                        p.teamName,
                        p.tournamentName,
                        formatINR(p.amount),
                        p.status,
                        formatDate(p.createdAt),
                      ]),
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#F5B82E] text-[#08080A] font-semibold rounded-lg disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
              </div>
            </div>

            <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                    <th className="py-3 px-4 text-left">UTR / Reference</th>
                    <th className="py-3 px-3 text-left">Method</th>
                    <th className="py-3 px-4 text-left">Team</th>
                    <th className="py-3 px-4 text-left">Tournament</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-4 text-left">Status</th>
                    <th className="py-3 px-4 text-left">Date</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPayments.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-[#71717A]">
                        No UPI payment records yet.
                      </td>
                    </tr>
                  ) : (
                    filteredPayments.map((p) => (
                      <tr key={p.id} className="border-b border-[#1E1E25] last:border-b-0">
                        <td className="py-3 px-4 font-mono text-xs text-[#F5B82E]">{p.utrNumber || p.transactionId}</td>
                        <td className="py-3 px-3 text-xs text-[#D4D4D8]">{p.channel === 'free' ? 'Free Entry' : 'UPI QR'}</td>
                        <td className="py-3 px-4 font-semibold text-[#F5F5F7]">{p.teamName}</td>
                        <td className="py-3 px-4 text-[#A1A1AA]">{p.tournamentName}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">{formatINR(p.amount)}</td>
                        <td className={`py-3 px-4 text-xs font-semibold ${statusColor(p.status)}`}>
                          {p.status}
                          {p.refundId && <div className="font-mono text-[10px] text-[#71717A]">Ref: {p.refundId}</div>}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#71717A]">{formatDate(p.createdAt)}</td>
                        <td className="py-3 px-4 text-right">
                          {(p.status === 'Approved' || p.status === 'Successful') && (
                            <button
                              type="button"
                              onClick={() => setRefundTarget(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#DC2626]/40 text-[#EF4444] rounded hover:bg-[#DC2626]/10"
                            >
                              <RefreshCw className="w-3 h-3" /> Record Refund
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            <form onSubmit={handleAddPrize} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 grid grid-cols-1 md:grid-cols-6 gap-4 items-end">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Tournament</label>
                <select value={pTourId} onChange={(e) => setPTourId(e.target.value)} className="w-full px-3 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
                  {tournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Winning Team</label>
                <select value={pTeamId} onChange={(e) => setPTeamId(e.target.value)} className="w-full px-3 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
                  {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Rank</label>
                <input type="number" min={1} max={10} value={pRank} onChange={(e) => setPRank(Number(e.target.value))} className="w-full px-3 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Prize (INR)</label>
                <input type="number" min={0} value={pAmount} onChange={(e) => setPAmount(Number(e.target.value))} className="w-full px-3 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Payout Ref</label>
                <input value={pRef} onChange={(e) => setPRef(e.target.value)} placeholder="UPI ref (optional)" className="w-full px-3 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
              </div>
              <button type="submit" disabled={!tournaments.length || !teams.length} className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg disabled:opacity-40">
                <Trophy className="w-4 h-4" /> Publish Winner
              </button>
            </form>

            <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                    <th className="py-3 px-4 text-left">Tournament</th>
                    <th className="py-3 px-3 text-center">Rank</th>
                    <th className="py-3 px-4 text-left">Team</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-4 text-left">Reference</th>
                    <th className="py-3 px-4 text-left">Payout Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {prizes.length === 0 ? (
                    <tr><td colSpan={7} className="py-10 text-center text-[#71717A]">No winners published yet.</td></tr>
                  ) : (
                    prizes.map((p) => (
                      <tr key={p.id} className="border-b border-[#1E1E25] last:border-b-0">
                        <td className="py-3 px-4 text-[#D4D4D8]">{p.tournamentName}</td>
                        <td className="py-3 px-3 text-center font-mono text-[#F5B82E]">#{p.rank}</td>
                        <td className="py-3 px-4 font-semibold text-[#F5F5F7]">{p.teamName}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5B82E]">{formatINR(p.amount)}</td>
                        <td className="py-3 px-4 font-mono text-xs text-[#A1A1AA]">{p.payoutReference || '—'}</td>
                        <td className="py-3 px-4">
                          <select
                            value={p.status}
                            onChange={(e) => void updatePrizeStatus(p, e.target.value as PrizeStatus)}
                            className="px-2 py-1 bg-[#08080A] border border-[#27272F] rounded text-xs"
                          >
                            <option value="Pending">Pending</option>
                            <option value="Processing">Processing</option>
                            <option value="Paid">Paid</option>
                            <option value="Failed">Failed</option>
                            <option value="Cancelled">Cancelled</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditPrize(p);
                              setEditPrizeAmount(p.amount);
                              setEditPrizeRef(p.payoutReference || '');
                            }}
                            className="p-1.5 text-[#A1A1AA] hover:text-[#F5B82E]"
                            title="Edit prize"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {p.status !== 'Cancelled' && (
                            <button
                              type="button"
                              onClick={() => setCancelPrizeTarget(p)}
                              className="p-1.5 text-[#A1A1AA] hover:text-[#EF4444]"
                              title="Cancel prize record"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {editPrize && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form onSubmit={handleSavePrizeEdit} className="w-full max-w-md bg-[#111114] border border-[#27272F] rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">
              Edit Prize — {editPrize.teamName}
            </h3>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Prize Amount (INR)</label>
              <input type="number" min={0} required value={editPrizeAmount} onChange={(e) => setEditPrizeAmount(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Payout Reference / Note</label>
              <input value={editPrizeRef} onChange={(e) => setEditPrizeRef(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditPrize(null)} className="px-4 py-2 text-xs border border-[#27272F] rounded-lg">Cancel</button>
              <button type="submit" disabled={busy} className="px-5 py-2 text-xs font-semibold bg-[#F5B82E] text-[#08080A] rounded-lg">Save Prize</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(refundTarget)}
        title="Record Manual UPI Refund"
        message={`Record a manual UPI refund of ${refundTarget ? formatINR(refundTarget.amount) : ''} to "${refundTarget?.teamName || ''}". Original payment record remains preserved.`}
        confirmLabel="Mark Refunded"
        tone="warning"
        requireReason
        reasonLabel="Refund UPI Reference / UTR"
        reasonPlaceholder="e.g., 512345678901"
        busy={busy}
        onCancel={() => setRefundTarget(null)}
        onConfirm={(ref) => void confirmRefund(ref)}
      />

      <ConfirmModal
        open={Boolean(cancelPrizeTarget)}
        title="Cancel Prize Record"
        message={`Cancel the prize payout entry for "${cancelPrizeTarget?.teamName || ''}"? It will be unpublished from winners.`}
        confirmLabel="Cancel Prize"
        tone="danger"
        requireReason
        reasonLabel="Cancellation reason"
        busy={busy}
        onCancel={() => setCancelPrizeTarget(null)}
        onConfirm={(reason) => void confirmCancelPrize(reason)}
      />
    </AdminLayout>
  );
}
