import { collection, doc, getDoc, getDocs, limit, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { Bell, Download, Eye, Send, Upload, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { PlayerLayout } from '../../components/PlayerLayout';
import { useAuth } from '../../context/AuthContext';
import { db, makeSafeId } from '../../lib/firebase';
import { downloadDataUrl } from '../../lib/media';
import { exportTableToPDF, formatDate, formatINR } from '../../lib/scoring';
import type { NotificationItem, Payment, PaymentScreenshot } from '../../lib/types';

export function PlayerPaymentsAndNotificationsPage({
  section,
}: {
  section: 'payments' | 'notifications' | 'support';
}) {
  const { user, profile } = useAuth();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [viewer, setViewer] = useState<{ title: string; dataUrl: string; fileName: string } | null>(null);

  const load = async () => {
    if (!user) return;
    if (section === 'payments') {
      const snap = await getDocs(query(collection(db, 'payments'), where('payerUid', '==', user.uid), limit(50)));
      setPayments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Payment));
    } else if (section === 'notifications') {
      const snap = await getDocs(query(collection(db, 'notifications'), where('recipientUid', '==', user.uid), limit(50)));
      setNotifications(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as NotificationItem)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );
    }
  };

  useEffect(() => {
    void load();
  }, [user, section]);

  const markRead = async (n: NotificationItem) => {
    await updateDoc(doc(db, 'notifications', n.id), { read: true });
    await load();
  };

  const openProof = async (p: Payment) => {
    if (!p.submissionId) return;
    const snap = await getDoc(doc(db, 'paymentScreenshots', p.submissionId));
    if (!snap.exists()) {
      setNotice('Screenshot is not available for this payment.');
      return;
    }
    const shot = snap.data() as PaymentScreenshot;
    setViewer({
      title: `${p.tournamentName} · UTR ${p.utrNumber || p.transactionId}`,
      dataUrl: shot.imageDataUrl,
      fileName: shot.fileName || `proof-${p.transactionId}.png`,
    });
  };

  const downloadReceipt = (p: Payment) => {
    const channel = p.channel === 'free' ? 'Free Entry' : 'UPI QR';
    exportTableToPDF(
      `gh-leagues-receipt-${p.utrNumber || p.transactionId}.pdf`,
      `Payment Receipt — ${p.utrNumber || p.transactionId}`,
      ['Field', 'Details'],
      [
        ['UTR / Transaction ID', p.utrNumber || p.transactionId],
        ['Payment Method', channel],
        ['Tournament', p.tournamentName],
        ['Squad', p.teamName],
        ['Amount', formatINR(p.amount)],
        ['Status', p.status],
        ['Date', formatDate(p.createdAt)],
      ],
    );
  };

  const statusColor = (status: Payment['status']) => {
    if (status === 'Approved' || status === 'Successful') return 'text-[#4ADE80]';
    if (status === 'Rejected' || status === 'Failed' || status === 'Refunded') return 'text-[#EF4444]';
    if (status === 'Resubmission Required') return 'text-[#FB923C]';
    return 'text-[#F5B82E]';
  };

  const handleSupport = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    await setDoc(doc(db, 'contactMessages', makeSafeId('sup')), {
      name: profile.fullName,
      email: profile.email,
      subject: subject.trim(),
      message: message.trim(),
      status: 'Open',
      createdAt: new Date().toISOString(),
    });
    setSubject('');
    setMessage('');
    setNotice('Support ticket sent. Our tournament team will reply by email.');
  };

  const titles = {
    payments: 'Payment History',
    notifications: 'Notifications',
    support: 'Support',
  };

  return (
    <PlayerLayout title={titles[section]}>
      {notice && <div className="mb-4 p-3 rounded-lg bg-[#F5B82E]/15 text-[#FDE68A] text-sm">{notice}</div>}

      {section === 'payments' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Link
              to="/player/payment-upload"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#F5B82E] text-[#08080A] rounded-lg hover:bg-[#E0A21B]"
            >
              <Upload className="w-3.5 h-3.5" /> Upload QR Payment Proof
            </Link>
          </div>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                  <th className="py-3 px-4 text-left">Transaction / UTR</th>
                  <th className="py-3 px-3 text-left">Channel</th>
                  <th className="py-3 px-4 text-left">Tournament</th>
                  <th className="py-3 px-4 text-left">Squad</th>
                  <th className="py-3 px-3 text-right">Amount</th>
                  <th className="py-3 px-4 text-left">Status</th>
                  <th className="py-3 px-4 text-left">Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {payments.length === 0 ? (
                  <tr><td colSpan={8} className="py-10 text-center text-[#71717A]">No payment transactions recorded yet.</td></tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id} className="border-b border-[#1E1E25] last:border-b-0">
                      <td className="py-3 px-4 font-mono text-xs text-[#F5B82E]">{p.utrNumber || p.transactionId}</td>
                      <td className="py-3 px-3 text-xs text-[#D4D4D8]">
                        {p.channel === 'free' ? 'Free Entry' : 'UPI QR'}
                      </td>
                      <td className="py-3 px-4 text-[#F5F5F7]">{p.tournamentName}</td>
                      <td className="py-3 px-4 text-[#A1A1AA]">{p.teamName}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{formatINR(p.amount)}</td>
                      <td className={`py-3 px-4 text-xs font-semibold ${statusColor(p.status)}`}>{p.status}</td>
                      <td className="py-3 px-4 text-xs text-[#71717A]">{formatDate(p.createdAt)}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        {p.submissionId && (
                          <button
                            type="button"
                            onClick={() => openProof(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#17171C] border border-[#27272F] rounded hover:border-[#F5B82E]"
                          >
                            <Eye className="w-3 h-3" /> Proof
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => downloadReceipt(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#17171C] border border-[#27272F] rounded hover:border-[#F5B82E]"
                        >
                          <Download className="w-3 h-3" /> PDF
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'notifications' && (
        <div className="bg-[#111114] border border-[#27272F] rounded-xl divide-y divide-[#1E1E25]">
          {notifications.length === 0 ? (
            <div className="p-10 text-center text-[#71717A]">
              <Bell className="w-7 h-7 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No notifications yet.</p>
            </div>
          ) : (
            notifications.map((n) => (
              <div key={n.id} className={`p-5 flex items-start justify-between gap-4 ${n.read ? 'opacity-65' : ''}`}>
                <div>
                  <div className="font-semibold text-sm text-[#F5F5F7]">{n.title}</div>
                  <p className="text-xs text-[#A1A1AA] mt-1">{n.message}</p>
                  <div className="text-[11px] text-[#71717A] mt-1">{formatDate(n.createdAt)}</div>
                </div>
                {!n.read && (
                  <button type="button" onClick={() => markRead(n)} className="text-xs text-[#F5B82E] hover:underline whitespace-nowrap">
                    Mark read
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {section === 'support' && (
        <form onSubmit={handleSupport} className="max-w-xl bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
          <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">Contact Tournament Support</h2>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1">Subject</label>
            <input required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Payment query, room issue, or roster edit" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1">Message</label>
            <textarea required rows={4} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Share tournament name, team code, and details..." className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
          </div>
          <button type="submit" className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#DC2626] text-white font-semibold text-sm rounded-lg">
            <Send className="w-4 h-4" /> Submit Ticket
          </button>
        </form>
      )}
      {viewer && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl p-6 max-w-2xl w-full space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-display text-xl font-bold text-[#F5F5F7] truncate">{viewer.title}</h3>
              <button type="button" onClick={() => setViewer(null)} className="p-1 text-[#A1A1AA] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-[#08080A] rounded-xl p-3 flex justify-center max-h-[70vh] overflow-auto">
              <img src={viewer.dataUrl} alt={viewer.title} className="max-w-full object-contain rounded" />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => downloadDataUrl(viewer.dataUrl, viewer.fileName)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#F5B82E] text-[#08080A] font-semibold text-xs rounded-lg"
              >
                <Download className="w-3.5 h-3.5" /> Download
              </button>
            </div>
          </div>
        </div>
      )}
    </PlayerLayout>
  );
}
