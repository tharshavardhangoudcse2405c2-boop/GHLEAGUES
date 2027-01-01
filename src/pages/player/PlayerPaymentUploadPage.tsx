import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Copy,
  Download,
  Eye,
  QrCode,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PlayerLayout } from '../../components/PlayerLayout';
import { useAuth } from '../../context/AuthContext';
import { OperationType, db, handleFirestoreError, makeSafeId } from '../../lib/firebase';
import { downloadDataUrl, normalizeUtr, prepareUploadedImage } from '../../lib/media';
import { runScreenshotOcr, type OcrVerificationResponse } from '../../lib/ocr';
import { formatDate, formatINR } from '../../lib/scoring';
import type {
  PaymentScreenshot,
  PaymentSubmission,
  Team,
  Tournament,
  TournamentQrCode,
  TournamentRegistration,
} from '../../lib/types';

export function PlayerPaymentUploadPage() {
  const { user, profile, getIdToken } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTourId = searchParams.get('tournamentId') || '';
  const initialTeamId = searchParams.get('teamId') || '';
  const resubmitParam = searchParams.get('resubmit') || '';

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [registrations, setRegistrations] = useState<TournamentRegistration[]>([]);
  const [submissions, setSubmissions] = useState<PaymentSubmission[]>([]);
  const [qrDoc, setQrDoc] = useState<TournamentQrCode | null>(null);
  const [loadingQr, setLoadingQr] = useState(false);

  const [selectedTourId, setSelectedTourId] = useState(initialTourId);
  const [selectedTeamId, setSelectedTeamId] = useState(initialTeamId);
  const [resubmitTarget, setResubmitTarget] = useState<PaymentSubmission | null>(null);

  const [utrNumber, setUtrNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentTime, setPaymentTime] = useState(() => new Date().toTimeString().slice(0, 5));

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [screenshotDataUrl, setScreenshotDataUrl] = useState('');
  const [screenshotFileName, setScreenshotFileName] = useState('');
  const [screenshotMimeType, setScreenshotMimeType] = useState('image/webp');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [processingImg, setProcessingImg] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successCode, setSuccessCode] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);

  const [fullQrModal, setFullQrModal] = useState(false);
  const [viewerScreenshot, setViewerScreenshot] = useState<{
    title: string;
    dataUrl: string;
    fileName: string;
  } | null>(null);

  const loadBase = async () => {
    if (!user) return;
    const [tSnap, tmSnap, rSnap, sSnap] = await Promise.all([
      getDocs(query(collection(db, 'tournaments'), limit(50))),
      getDocs(query(collection(db, 'teams'), where('captainUid', '==', user.uid), limit(10))),
      getDocs(query(collection(db, 'tournamentRegistrations'), where('captainUid', '==', user.uid), limit(50))),
      getDocs(query(collection(db, 'paymentSubmissions'), where('userId', '==', user.uid), limit(50))),
    ]);

    const tList = tSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament);
    const tmList = tmSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team);
    const rList = rSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as TournamentRegistration);
    const sList = sSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as PaymentSubmission)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    setTournaments(tList);
    setTeams(tmList);
    setRegistrations(rList);
    setSubmissions(sList);

    if (resubmitParam) {
      const target = sList.find(
        (s) =>
          s.id === resubmitParam &&
          (s.status === 'Rejected' ||
            s.status === 'Resubmission Required' ||
            s.status === 'UTR Mismatched' ||
            s.status === 'Amount Mismatch' ||
            s.status === 'Manual Review'),
      );
      if (target) {
        startResubmit(target);
        return;
      }
    }

    const paidTours = tList.filter((t) => t.entryFee > 0);
    if (!selectedTourId) {
      const preferred =
        (initialTourId && tList.find((t) => t.id === initialTourId)?.id) ||
        paidTours.find((t) => t.qrEnabled)?.id ||
        paidTours[0]?.id ||
        tList[0]?.id ||
        '';
      setSelectedTourId(preferred);
    }
    if (!selectedTeamId) {
      const preferredTeam =
        (initialTeamId && tmList.find((t) => t.id === initialTeamId)?.id) ||
        tmList[0]?.id ||
        '';
      setSelectedTeamId(preferredTeam);
    }
  };

  useEffect(() => {
    void loadBase();
  }, [user]);

  const selectedTour = useMemo(
    () => tournaments.find((t) => t.id === selectedTourId) || null,
    [tournaments, selectedTourId],
  );
  const selectedTeam = useMemo(
    () => teams.find((t) => t.id === selectedTeamId) || null,
    [teams, selectedTeamId],
  );

  useEffect(() => {
    if (selectedTour && !resubmitTarget) {
      setAmount(String(selectedTour.entryFee));
    }
  }, [selectedTour, resubmitTarget]);

  useEffect(() => {
    let active = true;
    async function loadQr() {
      if (!selectedTour || !selectedTour.qrEnabled) {
        setQrDoc(null);
        return;
      }
      setLoadingQr(true);
      try {
        const snap = await getDoc(doc(db, 'tournamentQrCodes', selectedTour.id));
        if (!active) return;
        if (snap.exists() && snap.data().enabled) {
          setQrDoc(snap.data() as TournamentQrCode);
        } else {
          setQrDoc(null);
        }
      } catch (err) {
        console.error('QR fetch failed:', err);
        if (active) setQrDoc(null);
      } finally {
        if (active) setLoadingQr(false);
      }
    }
    void loadQr();
    return () => {
      active = false;
    };
  }, [selectedTour]);

  const startResubmit = (sub: PaymentSubmission) => {
    setResubmitTarget(sub);
    setSelectedTourId(sub.tournamentId);
    setSelectedTeamId(sub.teamId);
    setUtrNumber(sub.utrNumber);
    setAmount(String(sub.amount));
    setPaymentDate(sub.paymentDate);
    setPaymentTime(sub.paymentTime);
    setScreenshotDataUrl('');
    setScreenshotFileName('');
    setError('');
    setSuccessCode('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelResubmit = () => {
    setResubmitTarget(null);
    setUtrNumber('');
    setScreenshotDataUrl('');
    setScreenshotFileName('');
    setUploadProgress(0);
    setSearchParams({});
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setProcessingImg(true);
    setUploadProgress(25);
    try {
      const prepared = await prepareUploadedImage(file, { maxDim: 1280 });
      setUploadProgress(80);
      setScreenshotDataUrl(prepared.dataUrl);
      setScreenshotFileName(prepared.fileName);
      setScreenshotMimeType(prepared.mimeType);
      setUploadProgress(100);
    } catch (err) {
      setUploadProgress(0);
      setError(err instanceof Error ? err.message : 'Unable to process payment screenshot.');
    } finally {
      setProcessingImg(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopyUpi = async () => {
    if (!qrDoc?.upiId) return;
    try {
      await navigator.clipboard.writeText(qrDoc.upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      setError('Could not copy UPI ID. Please copy it manually.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;
    setError('');
    setSuccessCode('');

    if (!selectedTour) {
      setError('Please select a tournament.');
      return;
    }
    if (!selectedTeam) {
      setError('Create your squad in "My Team" before submitting a payment.');
      return;
    }

    const cleanedUtr = normalizeUtr(utrNumber);
    if (cleanedUtr.length < 4 || cleanedUtr.length > 64) {
      setError('Enter a valid UTR / UPI Transaction Reference ID (4–64 characters).');
      return;
    }
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a valid payment amount greater than zero.');
      return;
    }
    if (!screenshotDataUrl) {
      setError('Please upload your payment screenshot before submitting.');
      return;
    }

    setSubmitting(true);
    setUploadProgress(20);
    const now = new Date().toISOString();

    try {
      // Duplicate UTR guard
      const utrSnap = await getDoc(doc(db, 'utrIndex', cleanedUtr));
      if (utrSnap.exists()) {
        const existingUtr = utrSnap.data();
        if (!resubmitTarget || existingUtr.submissionId !== resubmitTarget.id) {
          try {
            await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
              recipientUid: 'admin',
              recipientRole: 'admin',
              title: `Duplicate UTR Attempt — ${selectedTour.name}`,
              message: `${profile.fullName || 'Player'} (${selectedTeam.name}) attempted to reuse UTR "${cleanedUtr}".`,
              category: 'Security',
              read: false,
              createdAt: now,
            });
          } catch {
            // Non-blocking admin alert
          }
          setError('THIS TRANSACTION ID HAS ALREADY BEEN USED');
          setSubmitting(false);
          return;
        }
      }

      setUploadProgress(40);
      const idToken = await getIdToken();
      let ocrResult: OcrVerificationResponse | null = null;
      if (idToken) {
        try {
          ocrResult = await runScreenshotOcr({
            idToken,
            imageDataUrl: screenshotDataUrl,
            mimeType: screenshotMimeType,
            enteredUtr: cleanedUtr,
            expectedAmount: selectedTour.entryFee,
            submittedAmount: parsedAmount,
          });
        } catch (ocrErr) {
          ocrResult = {
            extractedUtr: '',
            normalizedEntered: cleanedUtr,
            normalizedExtracted: '',
            extractedAmount: null,
            confidence: 'none',
            confidenceScore: 0,
            matchStatus: 'UNREADABLE',
            amountMatch: Math.abs(parsedAmount - selectedTour.entryFee) < 0.01,
            suggestedPaymentStatus: 'Manual Review',
            suggestedRegistrationPaymentStatus: 'Manual Review',
            suggestedRegistrationApprovalStatus: 'Payment Pending Verification',
            ocrNotes: ocrErr instanceof Error ? `OCR error (${ocrErr.message}). Routed to manual review.` : 'Routed to manual review.',
            processedAt: now,
          };
        }
      }
      const nextStatus = ocrResult?.suggestedPaymentStatus || 'Pending Verification';
      const nextRegPayStatus = ocrResult?.suggestedRegistrationPaymentStatus || 'Pending Verification';
      const nextRegApprovalStatus = ocrResult?.suggestedRegistrationApprovalStatus || 'Payment Pending Verification';

      if (resubmitTarget) {
        const subId = resubmitTarget.id;

        await setDoc(doc(db, 'paymentScreenshots', subId), {
          submissionId: subId,
          userId: user.uid,
          imageDataUrl: screenshotDataUrl,
          mimeType: screenshotMimeType,
          fileName: screenshotFileName || 'payment-proof.webp',
          uploadedAt: now,
        });

        setUploadProgress(70);

        await updateDoc(doc(db, 'paymentSubmissions', subId), {
          utrNumber: cleanedUtr,
          extractedUtr: (ocrResult?.extractedUtr || '').slice(0, 64),
          expectedAmount: selectedTour.entryFee,
          extractedAmount: ocrResult?.extractedAmount ?? null,
          amount: parsedAmount,
          amountMatch: ocrResult?.amountMatch ?? Math.abs(parsedAmount - selectedTour.entryFee) < 0.01,
          paymentDate,
          paymentTime,
          screenshotFileName: screenshotFileName || 'payment-proof.webp',
          ocrStatus: ocrResult?.matchStatus === 'UNREADABLE' ? 'unreadable' : 'completed',
          ocrConfidence: ocrResult?.confidence || 'none',
          ocrConfidenceScore: ocrResult?.confidenceScore ?? 0,
          utrMatchStatus: ocrResult?.matchStatus || 'UNREADABLE',
          ocrNotes: (ocrResult?.ocrNotes || '').slice(0, 600),
          ocrProcessedAt: ocrResult?.processedAt || now,
          status: nextStatus,
          adminStatus: nextStatus === 'Rejected' ? 'Rejected' : 'Pending',
          ...(nextStatus === 'Rejected' ? { rejectionReason: (ocrResult?.ocrNotes || 'UTR mismatch').slice(0, 500) } : {}),
          updatedAt: now,
        });

        if (!utrSnap.exists() && nextStatus !== 'Rejected') {
          await setDoc(doc(db, 'utrIndex', cleanedUtr), {
            utrNumber: cleanedUtr,
            submissionId: subId,
            userId: user.uid,
            createdAt: now,
          });
        }

        if (resubmitTarget.registrationId) {
          await updateDoc(doc(db, 'tournamentRegistrations', resubmitTarget.registrationId), {
            paymentMethod: 'qr',
            paymentStatus: nextRegPayStatus,
            approvalStatus: nextRegApprovalStatus,
            submissionId: subId,
            updatedAt: now,
          });
        }

        if (resubmitTarget.paymentId) {
          await updateDoc(doc(db, 'payments', resubmitTarget.paymentId), {
            status: nextStatus,
            verified: false,
            method: 'UPI QR',
            submissionId: subId,
            utrNumber: cleanedUtr,
          });
        }

        setUploadProgress(100);
        setSuccessCode(`${resubmitTarget.submissionCode} (${nextStatus})`);
        setResubmitTarget(null);
      } else {
        const existingReg = registrations.find(
          (r) => r.tournamentId === selectedTour.id && r.teamId === selectedTeam.id,
        );
        if (
          existingReg &&
          (existingReg.paymentStatus === 'Successful' ||
            existingReg.paymentStatus === 'Approved' ||
            existingReg.paymentStatus === 'Pending Verification')
        ) {
          setError(
            `Your squad "${selectedTeam.name}" already has a ${existingReg.paymentStatus} payment for ${selectedTour.name}.`,
          );
          setSubmitting(false);
          return;
        }

        const subId = makeSafeId('psub');
        const subCode = `PAYSUB-${Date.now().toString(36).toUpperCase().slice(-5)}-${Math.floor(100 + Math.random() * 900)}`;
        const regId = existingReg?.id || makeSafeId('reg');
        const payId = existingReg?.paymentId || makeSafeId('pay');
        const regCode = existingReg?.registrationCode || `GHL-${Math.floor(1000 + Math.random() * 9000)}`;

        await setDoc(doc(db, 'paymentScreenshots', subId), {
          submissionId: subId,
          userId: user.uid,
          imageDataUrl: screenshotDataUrl,
          mimeType: screenshotMimeType,
          fileName: screenshotFileName || 'payment-proof.webp',
          uploadedAt: now,
        });

        setUploadProgress(65);

        if (nextStatus !== 'Rejected') {
          await setDoc(doc(db, 'utrIndex', cleanedUtr), {
            utrNumber: cleanedUtr,
            submissionId: subId,
            userId: user.uid,
            createdAt: now,
          });
        }

        await setDoc(doc(db, 'paymentSubmissions', subId), {
          submissionCode: subCode,
          userId: user.uid,
          playerName: profile.fullName || profile.username || 'Player',
          playerEmail: profile.email || '',
          teamId: selectedTeam.id,
          teamName: selectedTeam.name,
          tournamentId: selectedTour.id,
          tournamentName: selectedTour.name,
          registrationId: regId,
          paymentId: payId,
          utrNumber: cleanedUtr,
          extractedUtr: (ocrResult?.extractedUtr || '').slice(0, 64),
          expectedAmount: selectedTour.entryFee,
          extractedAmount: ocrResult?.extractedAmount ?? null,
          amount: parsedAmount,
          amountMatch: ocrResult?.amountMatch ?? Math.abs(parsedAmount - selectedTour.entryFee) < 0.01,
          paymentDate,
          paymentTime,
          screenshotFileName: screenshotFileName || 'payment-proof.webp',
          ocrStatus: ocrResult?.matchStatus === 'UNREADABLE' ? 'unreadable' : 'completed',
          ocrConfidence: ocrResult?.confidence || 'none',
          ocrConfidenceScore: ocrResult?.confidenceScore ?? 0,
          utrMatchStatus: ocrResult?.matchStatus || 'UNREADABLE',
          ocrNotes: (ocrResult?.ocrNotes || '').slice(0, 600),
          ocrProcessedAt: ocrResult?.processedAt || now,
          status: nextStatus,
          adminStatus: nextStatus === 'Rejected' ? 'Rejected' : 'Pending',
          ...(nextStatus === 'Rejected' ? { rejectionReason: (ocrResult?.ocrNotes || 'UTR mismatch').slice(0, 500) } : {}),
          createdAt: now,
          updatedAt: now,
        });

        setUploadProgress(85);

        if (existingReg) {
          await updateDoc(doc(db, 'tournamentRegistrations', regId), {
            paymentMethod: 'qr',
            paymentStatus: nextRegPayStatus,
            approvalStatus: nextRegApprovalStatus,
            paymentId: payId,
            submissionId: subId,
            updatedAt: now,
          });
        } else {
          await setDoc(doc(db, 'tournamentRegistrations', regId), {
            registrationCode: regCode,
            tournamentId: selectedTour.id,
            tournamentName: selectedTour.name,
            teamId: selectedTeam.id,
            teamName: selectedTeam.name,
            captainUid: user.uid,
            entryFee: selectedTour.entryFee,
            paymentMethod: 'qr',
            paymentStatus: nextRegPayStatus,
            paymentId: payId,
            submissionId: subId,
            approvalStatus: nextRegApprovalStatus,
            createdAt: now,
            updatedAt: now,
          });
        }

        if (existingReg?.paymentId) {
          await updateDoc(doc(db, 'payments', payId), {
            status: nextStatus,
            verified: false,
            method: 'UPI QR',
            submissionId: subId,
            utrNumber: cleanedUtr,
          });
        } else {
          await setDoc(doc(db, 'payments', payId), {
            transactionId: cleanedUtr,
            registrationId: regId,
            submissionId: subId,
            tournamentId: selectedTour.id,
            tournamentName: selectedTour.name,
            teamId: selectedTeam.id,
            teamName: selectedTeam.name,
            payerUid: user.uid,
            payerName: profile.fullName || profile.username || 'Player',
            amount: parsedAmount,
            currency: 'INR',
            method: 'UPI QR',
            channel: 'qr',
            utrNumber: cleanedUtr,
            status: nextStatus,
            verified: false,
            createdAt: now,
          });
        }

        try {
          await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
            recipientUid: 'admin',
            recipientRole: 'admin',
            title: `New QR Payment Proof (${nextStatus}) — ${selectedTour.name}`.slice(0, 140),
            message: `${selectedTeam.name} submitted ${formatINR(parsedAmount)} (UTR: ${cleanedUtr}, OCR: ${ocrResult?.extractedUtr || 'Unreadable'}).`.slice(0, 750),
            category: 'Payment',
            read: false,
            createdAt: now,
          });
        } catch {
          // Non-blocking admin alert
        }

        setUploadProgress(100);
        setSuccessCode(`${subCode} (${nextStatus})`);
      }

      setUtrNumber('');
      setScreenshotDataUrl('');
      setScreenshotFileName('');
      await loadBase();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit payment details.');
      try {
        handleFirestoreError(err, OperationType.WRITE, 'paymentSubmissions');
      } catch {
        // Error already displayed inline
      }
    } finally {
      setSubmitting(false);
    }
  };

  const openOwnScreenshot = async (sub: PaymentSubmission) => {
    try {
      const snap = await getDoc(doc(db, 'paymentScreenshots', sub.id));
      if (!snap.exists()) {
        setError('Screenshot not found for this submission.');
        return;
      }
      const data = snap.data() as PaymentScreenshot;
      setViewerScreenshot({
        title: `${sub.submissionCode} · UTR ${sub.utrNumber}`,
        dataUrl: data.imageDataUrl,
        fileName: data.fileName || `${sub.submissionCode}.png`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load screenshot.');
    }
  };

  const statusColor = (status: PaymentSubmission['status']) => {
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
    <PlayerLayout title="Payment Screenshot Upload">
      <div className="space-y-8">
        {successCode && (
          <div className="p-5 rounded-xl bg-[#16A34A]/15 border border-[#4ADE80]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#4ADE80] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-[#DCFCE7] tracking-wide">
                  PAYMENT DETAILS SUBMITTED SUCCESSFULLY. YOUR PAYMENT IS WAITING FOR ADMIN VERIFICATION.
                </p>
                <p className="text-xs text-[#BBF7D0] mt-1 font-mono">
                  Submission Reference: {successCode}
                </p>
              </div>
            </div>
            <Link
              to="/player/payments"
              className="px-4 py-2 bg-[#4ADE80] text-[#08080A] font-semibold text-xs rounded-lg whitespace-nowrap shrink-0"
            >
              View Payment History
            </Link>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/30 text-sm text-[#FCA5A5]">
            {error}
          </div>
        )}

        {resubmitTarget && (
          <div className="p-4 rounded-xl bg-[#FB923C]/10 border border-[#FB923C]/35 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-[#FED7AA]">
              Resubmitting <span className="font-mono font-semibold">{resubmitTarget.submissionCode}</span> for{' '}
              <span className="font-semibold">{resubmitTarget.tournamentName}</span>.
              {resubmitTarget.rejectionReason && (
                <div className="text-xs text-[#FCA5A5] mt-1">Reason: {resubmitTarget.rejectionReason}</div>
              )}
              {resubmitTarget.resubmissionNote && (
                <div className="text-xs text-[#FDE68A] mt-1">Admin Note: {resubmitTarget.resubmissionNote}</div>
              )}
            </div>
            <button
              type="button"
              onClick={cancelResubmit}
              className="px-3 py-1.5 text-xs border border-[#27272F] rounded-lg text-[#D4D4D8] hover:text-white"
            >
              Cancel Resubmission
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Left: Scan & Pay QR Reference */}
          <div className="lg:col-span-2 bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-5 h-fit">
            <div className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#F5B82E]" />
              <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">
                SCAN AND PAY – GH LEAGUES
              </h2>
            </div>

            {selectedTour && (
              <div className="space-y-1.5 text-xs bg-[#08080A] border border-[#27272F] rounded-lg p-3.5">
                <div className="flex justify-between gap-2">
                  <span className="text-[#71717A]">Tournament</span>
                  <span className="text-[#F5F5F7] font-medium text-right">{selectedTour.name}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#71717A]">Team</span>
                  <span className="text-[#F5F5F7] font-medium text-right">{selectedTeam?.name || 'Not selected'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#71717A]">Entry Fee</span>
                  <span className="font-mono font-bold text-[#F5B82E]">
                    {selectedTour.entryFee === 0 ? 'Free' : formatINR(selectedTour.entryFee)}
                  </span>
                </div>
              </div>
            )}

            {loadingQr ? (
              <div className="py-12 text-center text-xs text-[#71717A]">Loading tournament QR code...</div>
            ) : qrDoc ? (
              <div className="space-y-4">
                <div className="text-center">
                  <div className="text-xs font-semibold text-[#F5B82E] mb-3">{qrDoc.title}</div>
                  <div className="bg-white p-3 rounded-xl inline-block">
                    <img
                      src={qrDoc.imageDataUrl}
                      alt={qrDoc.title}
                      className="w-52 h-52 object-contain mx-auto"
                    />
                  </div>
                </div>

                {qrDoc.upiId && (
                  <div className="flex items-center justify-between gap-2 bg-[#08080A] border border-[#27272F] rounded-lg px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#71717A]">UPI ID</div>
                      <div className="font-mono text-xs text-[#F5F5F7] truncate">{qrDoc.upiId}</div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyUpi}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#17171C] border border-[#27272F] rounded hover:border-[#F5B82E] whitespace-nowrap shrink-0"
                    >
                      <Copy className="w-3 h-3 text-[#F5B82E]" />
                      {copiedUpi ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}

                {qrDoc.description && (
                  <p className="text-xs text-[#D4D4D8]">{qrDoc.description}</p>
                )}
                {qrDoc.instructions && (
                  <p className="text-xs text-[#A1A1AA] whitespace-pre-line leading-relaxed bg-[#0C0C0F] border border-[#1E1E25] rounded-lg p-3">
                    {qrDoc.instructions}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFullQrModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold bg-[#17171C] border border-[#27272F] rounded-lg hover:border-[#F5B82E]"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#F5B82E]" /> View Full QR
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadDataUrl(
                        qrDoc.imageDataUrl,
                        `gh-leagues-qr-${selectedTour?.id || 'tournament'}.png`,
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold bg-[#F5B82E] text-[#08080A] rounded-lg hover:bg-[#E0A21B]"
                  >
                    <Download className="w-3.5 h-3.5" /> Download QR
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-10 px-4 rounded-xl border border-dashed border-[#27272F] text-center space-y-2">
                <QrCode className="w-9 h-9 mx-auto text-[#71717A] opacity-40" />
                <p className="text-xs text-[#A1A1AA]">
                  No UPI QR code is currently enabled for this tournament.
                </p>
                <p className="text-[11px] text-[#71717A]">
                  Please contact tournament administrators or check back once the UPI QR code is published.
                </p>
              </div>
            )}
          </div>

          {/* Right: Screenshot Submission Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-3 bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-5"
          >
            <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">
              {resubmitTarget ? 'Resubmit Payment Proof' : 'Submit Payment Proof'}
            </h2>

            {/* Auto-displayed player identity */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#08080A] border border-[#27272F] rounded-lg p-4 text-xs">
              <div>
                <div className="text-[#71717A]">Player Name</div>
                <div className="text-[#F5F5F7] font-semibold mt-0.5">{profile?.fullName || profile?.username || '—'}</div>
              </div>
              <div>
                <div className="text-[#71717A]">Player ID</div>
                <div className="font-mono text-[#F5B82E] mt-0.5">{profile?.freeFireUid || user?.uid.slice(0, 12)}</div>
              </div>
            </div>

            {teams.length === 0 ? (
              <div className="p-4 rounded-lg bg-[#DC2626]/10 border border-[#DC2626]/30 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-[#FCA5A5]">Create your squad before submitting a tournament payment.</span>
                <Link to="/player/team" className="px-3.5 py-1.5 bg-[#F5B82E] text-[#08080A] font-semibold text-xs rounded-lg">
                  Create Squad
                </Link>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament</label>
                    <select
                      required
                      disabled={Boolean(resubmitTarget)}
                      value={selectedTourId}
                      onChange={(e) => setSelectedTourId(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm disabled:opacity-60"
                    >
                      {tournaments.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.entryFee === 0 ? 'Free' : formatINR(t.entryFee)}){t.qrEnabled ? ' · QR Ready' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Team Name</label>
                    <select
                      required
                      disabled={Boolean(resubmitTarget)}
                      value={selectedTeamId}
                      onChange={(e) => setSelectedTeamId(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm disabled:opacity-60"
                    >
                      {teams.map((tm) => (
                        <option key={tm.id} value={tm.id}>
                          {tm.name} ({tm.teamCode})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">UTR / UPI Transaction ID</label>
                    <input
                      required
                      value={utrNumber}
                      onChange={(e) => setUtrNumber(e.target.value)}
                      placeholder="e.g. 421839405812"
                      className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Payment Amount (INR)</label>
                    <input
                      required
                      type="number"
                      min={1}
                      step="1"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Payment Date</label>
                    <input
                      required
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Payment Time</label>
                    <input
                      required
                      type="time"
                      value={paymentTime}
                      onChange={(e) => setPaymentTime(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
                    />
                  </div>
                </div>

                {/* Screenshot Upload Field */}
                <div className="space-y-3">
                  <label className="block text-xs text-[#A1A1AA]">
                    Payment Screenshot (PNG, JPG, JPEG, or WEBP · Max 10 MB)
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  {screenshotDataUrl ? (
                    <div className="bg-[#08080A] border border-[#27272F] rounded-xl p-4 space-y-3">
                      <img
                        src={screenshotDataUrl}
                        alt="Uploaded payment proof preview"
                        className="max-h-72 mx-auto rounded-lg object-contain border border-[#1E1E25]"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                        <span className="text-[#A1A1AA] truncate max-w-[260px]">{screenshotFileName}</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#17171C] border border-[#27272F] rounded-lg hover:border-[#F5B82E]"
                          >
                            <RefreshCw className="w-3 h-3" /> Replace
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setScreenshotDataUrl('');
                              setScreenshotFileName('');
                              setUploadProgress(0);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-[#EF4444] border border-[#DC2626]/30 rounded-lg hover:bg-[#DC2626]/10"
                          >
                            <Trash2 className="w-3 h-3" /> Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={processingImg}
                      className="w-full py-10 px-6 rounded-xl border border-dashed border-[#3F3F46] bg-[#08080A] hover:border-[#F5B82E] transition-colors flex flex-col items-center justify-center gap-2 text-center"
                    >
                      <Upload className="w-7 h-7 text-[#F5B82E]" />
                      <span className="text-sm font-medium text-[#F5F5F7]">
                        {processingImg ? 'Preparing screenshot...' : 'Tap to upload screenshot from gallery or camera'}
                      </span>
                      <span className="text-xs text-[#71717A]">
                        Make sure the UTR number, amount, and date are clearly visible.
                      </span>
                    </button>
                  )}

                  {uploadProgress > 0 && uploadProgress < 100 && (
                    <div className="space-y-1">
                      <div className="h-1.5 w-full bg-[#1E1E25] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#F5B82E] transition-all duration-200"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                      <div className="text-[11px] text-[#A1A1AA] font-mono">Uploading {uploadProgress}%</div>
                    </div>
                  )}
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submitting || processingImg || !selectedTour || !selectedTeam}
                    className="w-full py-3 bg-[#DC2626] text-white font-display text-lg font-bold tracking-wider rounded-lg hover:bg-[#B91C1C] transition-colors disabled:opacity-45"
                  >
                    {submitting ? 'SUBMITTING...' : 'SUBMIT PAYMENT DETAILS'}
                  </button>
                  <p className="text-[11px] text-[#71717A] text-center mt-2">
                    Your slot stays Pending Verification until an administrator confirms your screenshot and UTR.
                  </p>
                </div>
              </>
            )}
          </form>
        </div>

        {/* Player's Previous QR Submissions */}
        <div className="space-y-3">
          <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">My Submitted Payment Proofs</h2>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                  <th className="py-3 px-4 text-left">Submission ID</th>
                  <th className="py-3 px-4 text-left">Tournament</th>
                  <th className="py-3 px-4 text-left">Team</th>
                  <th className="py-3 px-3 text-right">Amount</th>
                  <th className="py-3 px-4 text-left">UTR</th>
                  <th className="py-3 px-4 text-left">Payment Date</th>
                  <th className="py-3 px-4 text-left">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {submissions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-[#71717A]">
                      No QR payment proofs submitted yet.
                    </td>
                  </tr>
                ) : (
                  submissions.map((sub) => (
                    <tr key={sub.id} className="border-b border-[#1E1E25] last:border-b-0">
                      <td className="py-3 px-4 font-mono text-xs text-[#F5B82E]">{sub.submissionCode}</td>
                      <td className="py-3 px-4 text-[#F5F5F7]">{sub.tournamentName}</td>
                      <td className="py-3 px-4 text-[#A1A1AA]">{sub.teamName}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{formatINR(sub.amount)}</td>
                      <td className="py-3 px-4 font-mono text-xs text-[#D4D4D8]">{sub.utrNumber}</td>
                      <td className="py-3 px-4 text-xs text-[#71717A]">
                        {formatDate(sub.paymentDate)} {sub.paymentTime}
                      </td>
                      <td className="py-3 px-4">
                        <div className={`text-xs font-semibold ${statusColor(sub.status)}`}>{sub.status}</div>
                        {sub.rejectionReason && (
                          <div className="text-[11px] text-[#FCA5A5] mt-0.5 max-w-[200px]">{sub.rejectionReason}</div>
                        )}
                        {sub.resubmissionNote && (
                          <div className="text-[11px] text-[#FDE68A] mt-0.5 max-w-[200px]">{sub.resubmissionNote}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openOwnScreenshot(sub)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#17171C] border border-[#27272F] rounded hover:border-[#F5B82E]"
                        >
                          <Eye className="w-3 h-3" /> Proof
                        </button>
                        {(sub.status === 'Rejected' || sub.status === 'Resubmission Required') && (
                          <button
                            type="button"
                            onClick={() => startResubmit(sub)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#F5B82E] text-[#08080A] font-semibold rounded"
                          >
                            <RefreshCw className="w-3 h-3" /> Resubmit
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Full-size QR Code Modal */}
      {fullQrModal && qrDoc && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl p-6 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">{qrDoc.title}</h3>
              <button type="button" onClick={() => setFullQrModal(false)} className="p-1 text-[#A1A1AA] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-white p-4 rounded-xl flex justify-center">
              <img src={qrDoc.imageDataUrl} alt={qrDoc.title} className="w-72 h-72 object-contain" />
            </div>
            {qrDoc.upiId && (
              <div className="text-center font-mono text-sm text-[#F5B82E]">{qrDoc.upiId}</div>
            )}
            <button
              type="button"
              onClick={() =>
                downloadDataUrl(qrDoc.imageDataUrl, `gh-leagues-qr-${selectedTour?.id || 'tournament'}.png`)
              }
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg"
            >
              <Download className="w-4 h-4" /> Download QR Code
            </button>
          </div>
        </div>
      )}

      {/* Own Screenshot Viewer Modal */}
      {viewerScreenshot && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl p-6 max-w-2xl w-full space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-display text-xl font-bold text-[#F5F5F7] truncate">{viewerScreenshot.title}</h3>
              <button type="button" onClick={() => setViewerScreenshot(null)} className="p-1 text-[#A1A1AA] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-[#08080A] rounded-xl p-3 flex justify-center max-h-[70vh] overflow-auto">
              <img src={viewerScreenshot.dataUrl} alt={viewerScreenshot.title} className="max-w-full object-contain rounded" />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => downloadDataUrl(viewerScreenshot.dataUrl, viewerScreenshot.fileName)}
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
