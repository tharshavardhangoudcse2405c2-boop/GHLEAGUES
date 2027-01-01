import { collection, doc, getDoc, getDocs, limit, query, setDoc, where } from 'firebase/firestore';
import { Calendar, CheckCircle2, Copy, Download, QrCode, Upload, Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PlayerLayout } from '../../components/PlayerLayout';
import { useAuth } from '../../context/AuthContext';
import { getTournamentBanner } from '../../lib/assets';
import { db, makeSafeId } from '../../lib/firebase';
import { downloadDataUrl } from '../../lib/media';
import { formatDate, formatINR } from '../../lib/scoring';
import type { Team, Tournament, TournamentQrCode, TournamentRegistration } from '../../lib/types';

export function PlayerJoinTournamentPage() {
  const { user, profile } = useAuth();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [regs, setRegs] = useState<TournamentRegistration[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [qrModal, setQrModal] = useState<{ tour: Tournament; qr: TournamentQrCode } | null>(null);
  const [loadingQrId, setLoadingQrId] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);

  const load = async () => {
    if (!user) return;
    const [tSnap, tmSnap, rSnap] = await Promise.all([
      getDocs(query(collection(db, 'tournaments'), limit(50))),
      getDocs(query(collection(db, 'teams'), where('captainUid', '==', user.uid), limit(10))),
      getDocs(query(collection(db, 'tournamentRegistrations'), where('captainUid', '==', user.uid), limit(50))),
    ]);
    setTournaments(tSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament));
    const tList = tmSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team);
    setTeams(tList);
    if (!selectedTeamId && tList.length) setSelectedTeamId(tList[0].id);
    setRegs(rSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as TournamentRegistration));
  };

  useEffect(() => {
    void load();
  }, [user]);

  const openQrPayment = async (tour: Tournament) => {
    setError('');
    setNotice('');
    if (!teams.find((t) => t.id === selectedTeamId)) {
      setError('Create your squad in "My Team" before joining a tournament.');
      return;
    }
    setLoadingQrId(tour.id);
    try {
      const snap = await getDoc(doc(db, 'tournamentQrCodes', tour.id));
      if (!snap.exists() || !snap.data().enabled) {
        setError('UPI QR code has not been enabled for this tournament yet. Please check back soon or contact support.');
        return;
      }
      setQrModal({ tour, qr: snap.data() as TournamentQrCode });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tournament QR code.');
    } finally {
      setLoadingQrId(null);
    }
  };

  const handleRegisterFree = async (tour: Tournament) => {
    setError('');
    setNotice('');
    if (!user || !profile) return;
    const team = teams.find((t) => t.id === selectedTeamId);
    if (!team) {
      setError('Create your squad in "My Team" before joining a tournament.');
      return;
    }
    if (regs.some((r) => r.tournamentId === tour.id && r.teamId === team.id)) {
      setError(`Your squad "${team.name}" is already registered for ${tour.name}.`);
      return;
    }

    setBusyId(tour.id);
    const regId = makeSafeId('reg');
    const regCode = `GHL-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date().toISOString();

    try {
      await setDoc(doc(db, 'tournamentRegistrations', regId), {
        registrationCode: regCode,
        tournamentId: tour.id,
        tournamentName: tour.name,
        teamId: team.id,
        teamName: team.name,
        captainUid: user.uid,
        entryFee: 0,
        paymentMethod: 'free',
        paymentStatus: 'Pending',
        approvalStatus: 'Pending',
        createdAt: now,
      });
      setNotice(`Registered "${team.name}" for ${tour.name}. Code: ${regCode}. Awaiting admin confirmation.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PlayerLayout title="Join Tournament">
      <div className="space-y-6">
        {notice && <div className="p-3.5 rounded-lg bg-[#F5B82E]/15 border border-[#F5B82E]/30 text-sm text-[#FDE68A]">{notice}</div>}
        {error && <div className="p-3.5 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/30 text-sm text-[#FCA5A5]">{error}</div>}

        <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {teams.length === 0 ? (
            <>
              <div className="text-sm text-[#A1A1AA]">You need a registered squad before entering tournaments.</div>
              <Link to="/player/team" className="px-4 py-2 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg whitespace-nowrap">
                Create Squad First
              </Link>
            </>
          ) : (
            <>
              <div className="text-sm text-[#A1A1AA]">
                Select squad to register · Paid tournaments use manual <span className="text-[#F5B82E] font-medium">UPI QR verification</span>
              </div>
              <select
                value={selectedTeamId}
                onChange={(e) => setSelectedTeamId(e.target.value)}
                className="px-4 py-2 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
              >
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.teamCode})</option>)}
              </select>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {tournaments.map((t) => {
            const existingReg = regs.find((r) => r.tournamentId === t.id && r.teamId === selectedTeamId);
            const slotsLeft = Math.max(0, t.maxTeams - (t.registeredCount || 0));
            return (
              <div key={t.id} className="bg-[#111114] border border-[#27272F] rounded-xl overflow-hidden flex flex-col">
                <div className="aspect-[16/9] bg-[#17171C]">
                  <img
                    src={getTournamentBanner(t.bannerUrl, t.maps)}
                    alt={t.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="text-xs text-[#F5B82E] mb-1">{t.status} · {t.gameMode || 'Squad'}</div>
                  <h3 className="font-display text-2xl font-bold text-[#F5F5F7] mb-3">{t.name}</h3>
                  <div className="grid grid-cols-2 gap-3 py-3 border-y border-[#1E1E25] text-sm mb-4">
                    <div>
                      <div className="text-xs text-[#71717A]">Prize Pool</div>
                      <div className="font-mono font-bold text-[#F5B82E]">{formatINR(t.prizePool)}</div>
                    </div>
                    <div>
                      <div className="text-xs text-[#71717A]">Entry Fee</div>
                      <div className="font-mono font-bold text-[#F5F5F7]">
                        {t.entryFee === 0 ? 'Free' : formatINR(t.entryFee)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#A1A1AA] mb-4">
                    <span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {formatDate(t.tournamentDate)}</span>
                    <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" /> {slotsLeft} slots left</span>
                  </div>

                  <div className="mt-auto space-y-2">
                    {existingReg ? (
                      <div className="space-y-2">
                        <div className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#17171C] border border-[#27272F] text-[#D4D4D8] font-semibold text-xs rounded-lg">
                          <CheckCircle2 className="w-4 h-4 text-[#F5B82E]" />
                          {existingReg.approvalStatus === 'Confirmed' || existingReg.approvalStatus === 'Approved'
                            ? 'Registration Confirmed'
                            : `Status: ${existingReg.paymentStatus}`}
                        </div>
                        {(existingReg.paymentStatus === 'Rejected' || existingReg.paymentStatus === 'Resubmission Required') && existingReg.submissionId && (
                          <Link
                            to={`/player/payment-upload?resubmit=${existingReg.submissionId}`}
                            className="w-full inline-flex items-center justify-center gap-2 py-2 bg-[#F5B82E] text-[#08080A] font-semibold text-xs rounded-lg hover:bg-[#E0A21B]"
                          >
                            <Upload className="w-3.5 h-3.5" /> Resubmit Payment Proof
                          </Link>
                        )}
                      </div>
                    ) : t.entryFee === 0 ? (
                      <button
                        type="button"
                        disabled={busyId === t.id || !teams.length}
                        onClick={() => handleRegisterFree(t)}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] disabled:opacity-45"
                      >
                        {busyId === t.id ? 'Registering...' : 'Register Free Entry'}
                      </button>
                    ) : t.qrEnabled ? (
                      <>
                        <button
                          type="button"
                          disabled={loadingQrId === t.id || !teams.length}
                          onClick={() => openQrPayment(t)}
                          className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] disabled:opacity-45"
                        >
                          <QrCode className="w-4 h-4 shrink-0" />
                          {loadingQrId === t.id ? 'Loading QR...' : `Scan & Pay ${formatINR(t.entryFee)} (UPI QR)`}
                        </button>
                        <Link
                          to={`/player/payment-upload?tournamentId=${t.id}&teamId=${selectedTeamId}`}
                          className="w-full inline-flex items-center justify-center gap-2 py-2 bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] text-[#F5F5F7] font-medium text-xs rounded-lg"
                        >
                          <Upload className="w-3.5 h-3.5 text-[#F5B82E]" /> Already Paid? Upload Screenshot
                        </Link>
                      </>
                    ) : (
                      <div className="w-full py-2.5 px-3 text-center text-xs bg-[#17171C] border border-[#27272F] text-[#A1A1AA] rounded-lg">
                        UPI QR code not published yet
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SCAN AND PAY Modal */}
      {qrModal && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-[#F5B82E]/40 rounded-2xl p-6 max-w-md w-full space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">
                  SCAN AND PAY – GH LEAGUES
                </h3>
                <p className="text-xs text-[#A1A1AA] mt-0.5">{qrModal.qr.title}</p>
              </div>
              <button type="button" onClick={() => setQrModal(null)} className="p-1 text-[#A1A1AA] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#08080A] border border-[#27272F] rounded-lg p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between gap-2">
                <span className="text-[#71717A]">Tournament</span>
                <span className="text-[#F5F5F7] font-semibold text-right">{qrModal.tour.name}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#71717A]">Team</span>
                <span className="text-[#F5F5F7] font-semibold text-right">
                  {teams.find((tm) => tm.id === selectedTeamId)?.name || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#71717A]">Entry Fee</span>
                <span className="font-mono font-bold text-[#F5B82E]">{formatINR(qrModal.tour.entryFee)}</span>
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-xl flex justify-center">
              <img
                src={qrModal.qr.imageDataUrl}
                alt={qrModal.qr.title}
                className="w-56 h-56 object-contain"
              />
            </div>

            {qrModal.qr.upiId && (
              <div className="flex items-center justify-between gap-2 bg-[#08080A] border border-[#27272F] rounded-lg px-3.5 py-2 text-xs">
                <span className="font-mono text-[#F5F5F7] truncate">{qrModal.qr.upiId}</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(qrModal.qr.upiId || '');
                    setCopiedUpi(true);
                    setTimeout(() => setCopiedUpi(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 text-[#F5B82E] whitespace-nowrap shrink-0"
                >
                  <Copy className="w-3 h-3" /> {copiedUpi ? 'Copied' : 'Copy UPI'}
                </button>
              </div>
            )}

            {qrModal.qr.instructions && (
              <p className="text-[11px] text-[#A1A1AA] whitespace-pre-line leading-relaxed">
                {qrModal.qr.instructions}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => downloadDataUrl(qrModal.qr.imageDataUrl, `gh-leagues-qr-${qrModal.tour.id}.png`)}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold bg-[#17171C] border border-[#27272F] rounded-lg hover:border-[#F5B82E]"
              >
                <Download className="w-3.5 h-3.5 text-[#F5B82E]" /> Download QR
              </button>
              <Link
                to={`/player/payment-upload?tournamentId=${qrModal.tour.id}&teamId=${selectedTeamId}`}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold bg-[#F5B82E] text-[#08080A] rounded-lg hover:bg-[#E0A21B]"
              >
                <Upload className="w-3.5 h-3.5" /> Submit Payment Details
              </Link>
            </div>
          </div>
        </div>
      )}
    </PlayerLayout>
  );
}
