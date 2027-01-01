import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmModal } from '../../components/ConfirmModal';
import { PlayerLayout } from '../../components/PlayerLayout';
import { useAuth } from '../../context/AuthContext';
import { db, makeSafeId } from '../../lib/firebase';
import { formatDate } from '../../lib/scoring';
import type { OrganizerApplication } from '../../lib/types';

export function PlayerBecomeOrganizerPage() {
  const { user, profile, isOrganizer, organizerStatus, refreshProfile } = useAuth();
  const [applications, setApplications] = useState<OrganizerApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [withdrawTarget, setWithdrawTarget] = useState<OrganizerApplication | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [email, setEmail] = useState(profile?.email || user?.email || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [gamingExperience, setGamingExperience] = useState('');
  const [organizingExperience, setOrganizingExperience] = useState('');
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (profile) {
      if (!fullName) setFullName(profile.fullName || '');
      if (!email) setEmail(profile.email || '');
      if (!phone) setPhone(profile.phone || '');
    }
  }, [profile]);

  const loadApplications = async () => {
    if (!user) return;
    setLoading(true);
    try {
      await refreshProfile();
      const snap = await getDocs(
        query(
          collection(db, 'organizerApplications'),
          where('applicantUid', '==', user.uid),
          limit(20),
        ),
      );
      setApplications(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as OrganizerApplication)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your applications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadApplications();
  }, [user]);

  const hasPending = applications.some((a) => a.status === 'Pending');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || submitting) return;
    setError('');
    setNotice('');

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (phone.trim().length < 5) {
      setError('Please provide a valid phone number.');
      return;
    }
    if (gamingExperience.trim().length < 5) {
      setError('Please describe your Free Fire gaming experience (at least 5 characters).');
      return;
    }
    if (organizingExperience.trim().length < 3) {
      setError('Please describe your tournament organizing experience (or enter "New organizer").');
      return;
    }
    if (reason.trim().length < 10) {
      setError('Please explain why you want to become a tournament organizer (at least 10 characters).');
      return;
    }

    setSubmitting(true);
    const id = makeSafeId('oapp');
    const now = new Date().toISOString();
    try {
      await setDoc(doc(db, 'organizerApplications', id), {
        applicantUid: user.uid,
        fullName: fullName.trim().slice(0, 80),
        email: email.trim().slice(0, 160),
        phone: phone.trim().slice(0, 24),
        gamingExperience: gamingExperience.trim().slice(0, 1000),
        organizingExperience: organizingExperience.trim().slice(0, 1000),
        reason: reason.trim().slice(0, 1200),
        status: 'Pending',
        createdAt: now,
        updatedAt: now,
      });

      // Best-effort Super Admin alert
      try {
        await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
          recipientUid: 'admin',
          recipientRole: 'admin',
          title: 'New Organizer Application',
          message: `${fullName.trim()} (${email.trim()}) applied to become a Tournament Organizer.`,
          category: 'Organizer',
          read: false,
          createdAt: now,
        });
      } catch {
        // Non-blocking alert
      }

      setNotice('Your Tournament Organizer application has been submitted for Super Admin review.');
      setGamingExperience('');
      setOrganizingExperience('');
      setReason('');
      await loadApplications();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit organizer application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    if (!withdrawTarget) return;
    setWithdrawing(true);
    setError('');
    try {
      await deleteDoc(doc(db, 'organizerApplications', withdrawTarget.id));
      setNotice('Withdrew your pending organizer application.');
      setWithdrawTarget(null);
      await loadApplications();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not withdraw application.');
    } finally {
      setWithdrawing(false);
    }
  };

  const statusTone = (status: OrganizerApplication['status']) => {
    if (status === 'Approved') return 'bg-[#16A34A]/15 text-[#4ADE80] border-[#16A34A]/30';
    if (status === 'Rejected' || status === 'Suspended') {
      return 'bg-[#DC2626]/15 text-[#FCA5A5] border-[#DC2626]/30';
    }
    return 'bg-[#F5B82E]/15 text-[#FDE68A] border-[#F5B82E]/30';
  };

  return (
    <PlayerLayout title="Become a Tournament Organizer">
      <div className="space-y-6 max-w-4xl">
        <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs text-[#F5B82E] font-semibold uppercase tracking-wider">
              <Award className="w-4 h-4" /> Official Organizer Program
            </div>
            <h2 className="font-display text-3xl font-bold text-[#F5F5F7]">
              BECOME A TOURNAMENT ORGANIZER
            </h2>
            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              Approved organizers receive a dedicated Tournament Organizer Dashboard to submit
              tournament proposals, configure schedules and maps, monitor registrations, and post
              tournament announcements. Organizer accounts do <strong className="text-[#F5F5F7]">not</strong>{' '}
              receive Super Admin permissions — tournament approvals, payment verification, and
              official scoring remain exclusively under Super Admin control.
            </p>
          </div>
          {isOrganizer && (
            <Link
              to="/organizer/dashboard"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-xs rounded-lg hover:bg-[#E0A21B] whitespace-nowrap"
            >
              Open Organizer Dashboard <ArrowRight className="w-4 h-4" />
            </Link>
          )}
        </div>

        {organizerStatus === 'suspended' && (
          <div className="p-4 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-sm text-[#FCA5A5]">
            Your Tournament Organizer role is currently <strong>Suspended</strong> by a Super Admin.
            Contact support to request reactivation.
          </div>
        )}

        {organizerStatus === 'revoked' && (
          <div className="p-4 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-sm text-[#FCA5A5]">
            Your Tournament Organizer permissions were <strong>Revoked</strong> by a Super Admin.
          </div>
        )}

        {isOrganizer && (
          <div className="p-4 rounded-xl bg-[#16A34A]/15 border border-[#16A34A]/35 text-sm text-[#86EFAC] flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" /> Your account is an active{' '}
              <strong>Tournament Organizer</strong>. You can create proposals and manage your
              approved tournaments inside the Organizer Portal.
            </span>
            <Link
              to="/organizer/create-tournament"
              className="px-4 py-1.5 bg-[#16A34A] text-white text-xs font-semibold rounded-lg"
            >
              Create Tournament
            </Link>
          </div>
        )}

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

        {!isOrganizer && organizerStatus !== 'suspended' && !hasPending && (
          <form onSubmit={handleSubmit} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-5">
            <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">Organizer Application</h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Full Name *</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Email *</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Phone Number *</label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Gaming Experience *</label>
              <textarea
                required
                rows={3}
                value={gamingExperience}
                onChange={(e) => setGamingExperience(e.target.value)}
                placeholder="Your Free Fire rank, guild leadership, competitive history..."
                className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament Organizing Experience *</label>
              <textarea
                required
                rows={3}
                value={organizingExperience}
                onChange={(e) => setOrganizingExperience(e.target.value)}
                placeholder="Custom rooms, scrims, or local cups you have hosted (or write 'First time organizing')."
                className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Reason for Becoming an Organizer *</label>
              <textarea
                required
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe the tournaments you plan to host for the GH LEAGUES community."
                className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 bg-[#F5B82E] hover:bg-[#E0A21B] text-[#08080A] font-semibold text-sm rounded-lg transition-colors disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Submit Organizer Application'}
              </button>
            </div>
          </form>
        )}

        <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#27272F] bg-[#0C0C0F] flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#F5B82E]" />
            <h3 className="font-display text-xl font-bold text-[#F5F5F7]">Application History</h3>
          </div>
          {loading ? (
            <div className="p-8 text-center text-sm text-[#71717A]">Loading applications...</div>
          ) : applications.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#71717A]">
              You have not submitted an organizer application yet.
            </div>
          ) : (
            <div className="divide-y divide-[#1E1E25]">
              {applications.map((app) => (
                <div key={app.id} className="p-5 flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold text-[#F5F5F7]">{app.fullName}</span>
                      <span
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${statusTone(
                          app.status,
                        )}`}
                      >
                        {app.status}
                      </span>
                    </div>
                    <div className="text-xs text-[#A1A1AA]">
                      {app.email} · {app.phone} · Applied {formatDate(app.createdAt)}
                    </div>
                    <p className="text-xs text-[#D4D4D8] mt-1">{app.reason}</p>
                    {app.rejectionReason && (
                      <div className="text-xs text-[#FCA5A5] mt-1">
                        Admin Note: {app.rejectionReason}
                      </div>
                    )}
                  </div>
                  {app.status === 'Pending' && (
                    <button
                      type="button"
                      onClick={() => setWithdrawTarget(app)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#DC2626]/40 text-[#EF4444] rounded-lg hover:bg-[#DC2626]/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Withdraw
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(withdrawTarget)}
        title="Withdraw Application"
        message="Withdraw your pending Tournament Organizer application?"
        confirmLabel="Withdraw"
        tone="danger"
        busy={withdrawing}
        onCancel={() => setWithdrawTarget(null)}
        onConfirm={() => void handleWithdraw()}
      />
    </PlayerLayout>
  );
}
