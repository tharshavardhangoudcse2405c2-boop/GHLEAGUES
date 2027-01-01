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
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Copy,
  Download,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { PlayerLayout } from '../../components/PlayerLayout';
import { useAuth } from '../../context/AuthContext';
import { getTournamentBanner } from '../../lib/assets';
import { db, makeSafeId } from '../../lib/firebase';
import { downloadDataUrl, normalizeUtr, prepareUploadedImage } from '../../lib/media';
import { runScreenshotOcr, type OcrVerificationResponse } from '../../lib/ocr';
import { formatDate, formatINR } from '../../lib/scoring';
import type {
  RosterMember,
  Team,
  Tournament,
  TournamentQrCode,
  TournamentRegistration,
} from '../../lib/types';

type WizardStep = 1 | 2 | 3 | 4 | 5;

const STEP_LABELS: Array<{ num: WizardStep; title: string }> = [
  { num: 1, title: 'Select Tournament' },
  { num: 2, title: 'Team Details' },
  { num: 3, title: 'QR Payment' },
  { num: 4, title: 'Payment Proof' },
  { num: 5, title: 'Review & Submit' },
];

export function PlayerJoinTournamentPage() {
  const { user, profile, getIdToken } = useAuth();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [regs, setRegs] = useState<TournamentRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Wizard state
  const [step, setStep] = useState<WizardStep>(1);
  const [selectedTour, setSelectedTour] = useState<Tournament | null>(null);
  const [qrDoc, setQrDoc] = useState<TournamentQrCode | null>(null);
  const [loadingQr, setLoadingQr] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Step 2: Team Details
  const [useExistingTeamId, setUseExistingTeamId] = useState<string>('new');
  const [teamName, setTeamName] = useState('');
  const [teamLogoUrl, setTeamLogoUrl] = useState('');
  const [captainName, setCaptainName] = useState('');
  const [captainEmail, setCaptainEmail] = useState('');
  const [captainPhone, setCaptainPhone] = useState('');
  const [players, setPlayers] = useState<RosterMember[]>([
    { slot: 'Player 1 (IGL)', name: '', freeFireUid: '' },
    { slot: 'Player 2', name: '', freeFireUid: '' },
    { slot: 'Player 3', name: '', freeFireUid: '' },
    { slot: 'Player 4', name: '', freeFireUid: '' },
    { slot: 'Substitute (Optional)', name: '', freeFireUid: '', isSubstitute: true },
  ]);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Step 4: Payment Details
  const [utrNumber, setUtrNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentTime, setPaymentTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const shotInputRef = useRef<HTMLInputElement | null>(null);
  const [screenshotDataUrl, setScreenshotDataUrl] = useState('');
  const [screenshotFileName, setScreenshotFileName] = useState('');
  const [screenshotMimeType, setScreenshotMimeType] = useState('image/webp');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [processingImg, setProcessingImg] = useState(false);

  // Step 5: Submit & OCR Outcome
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitStage, setSubmitStage] = useState('');
  const [resultSummary, setResultSummary] = useState<{
    registrationCode: string;
    submissionCode: string;
    paymentStatus: string;
    approvalStatus: string;
    ocr?: OcrVerificationResponse | null;
    isFree?: boolean;
  } | null>(null);

  const [fullQrModal, setFullQrModal] = useState(false);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [tSnap, tmSnap, rSnap] = await Promise.all([
        getDocs(query(collection(db, 'tournaments'), limit(60))),
        getDocs(query(collection(db, 'teams'), where('captainUid', '==', user.uid), limit(15))),
        getDocs(query(collection(db, 'tournamentRegistrations'), where('captainUid', '==', user.uid), limit(60))),
      ]);
      const tList = tSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as Tournament)
        .filter((t) => !t.publicationStatus || t.publicationStatus === 'Published');
      const tmList = tmSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team);
      setTournaments(tList);
      setTeams(tmList);
      setRegs(rSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as TournamentRegistration));
      if (tmList.length > 0 && useExistingTeamId === 'new' && !teamName) {
        prefillTeam(tmList[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tournaments and teams.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user]);

  useEffect(() => {
    if (profile) {
      if (!captainName) setCaptainName(profile.fullName || profile.username || '');
      if (!captainEmail) setCaptainEmail(profile.email || '');
      if (!captainPhone) setCaptainPhone(profile.phone || '');
    }
  }, [profile]);

  const prefillTeam = (team: Team) => {
    setUseExistingTeamId(team.id);
    setTeamName(team.name);
    setTeamLogoUrl(team.logoUrl || '');
    setCaptainName(team.captainName || profile?.fullName || '');
    setCaptainEmail(team.captainEmail || profile?.email || '');
    setCaptainPhone(team.captainPhone || profile?.phone || '');
    const filled: RosterMember[] = [
      { slot: 'Player 1 (IGL)', name: team.roster?.[0]?.name || '', freeFireUid: team.roster?.[0]?.freeFireUid || '' },
      { slot: 'Player 2', name: team.roster?.[1]?.name || '', freeFireUid: team.roster?.[1]?.freeFireUid || '' },
      { slot: 'Player 3', name: team.roster?.[2]?.name || '', freeFireUid: team.roster?.[2]?.freeFireUid || '' },
      { slot: 'Player 4', name: team.roster?.[3]?.name || '', freeFireUid: team.roster?.[3]?.freeFireUid || '' },
      {
        slot: 'Substitute (Optional)',
        name: team.roster?.[4]?.name || '',
        freeFireUid: team.roster?.[4]?.freeFireUid || '',
        isSubstitute: true,
      },
    ];
    setPlayers(filled);
  };

  const resetToNewTeam = () => {
    setUseExistingTeamId('new');
    setTeamName('');
    setTeamLogoUrl('');
    setCaptainName(profile?.fullName || '');
    setCaptainEmail(profile?.email || '');
    setCaptainPhone(profile?.phone || '');
    setPlayers([
      { slot: 'Player 1 (IGL)', name: profile?.fullName || '', freeFireUid: profile?.freeFireUid || '' },
      { slot: 'Player 2', name: '', freeFireUid: '' },
      { slot: 'Player 3', name: '', freeFireUid: '' },
      { slot: 'Player 4', name: '', freeFireUid: '' },
      { slot: 'Substitute (Optional)', name: '', freeFireUid: '', isSubstitute: true },
    ]);
  };

  const selectTournament = async (tour: Tournament) => {
    setError('');
    setNotice('');
    setResultSummary(null);
    setSelectedTour(tour);
    setAmount(String(tour.entryFee));
    setQrDoc(null);
    setStep(2);

    if (tour.entryFee > 0) {
      setLoadingQr(true);
      try {
        const snap = await getDoc(doc(db, 'tournamentQrCodes', tour.id));
        if (snap.exists() && snap.data().enabled) {
          setQrDoc(snap.data() as TournamentQrCode);
        }
      } catch (err) {
        console.error('QR load warning:', err);
      } finally {
        setLoadingQr(false);
      }
    }
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const prepared = await prepareUploadedImage(file, { maxDim: 400 });
      setTeamLogoUrl(prepared.dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload team logo.');
    } finally {
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleScreenshotChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setProcessingImg(true);
    setUploadProgress(20);
    try {
      const prepared = await prepareUploadedImage(file, { maxDim: 1400 });
      setUploadProgress(80);
      setScreenshotDataUrl(prepared.dataUrl);
      setScreenshotFileName(prepared.fileName);
      setScreenshotMimeType(prepared.mimeType);
      setUploadProgress(100);
    } catch (err) {
      setUploadProgress(0);
      setError(err instanceof Error ? err.message : 'Unable to process screenshot.');
    } finally {
      setProcessingImg(false);
      if (shotInputRef.current) shotInputRef.current.value = '';
    }
  };

  const updatePlayer = (index: number, field: 'name' | 'freeFireUid', value: string) => {
    setPlayers((prev) => prev.map((p, i) => (i === index ? { ...p, [field]: value } : p)));
  };

  const validateTeamDetails = (): string | null => {
    if (teamName.trim().length < 2) return 'Team name must be at least 2 characters.';
    if (captainName.trim().length < 2) return 'Captain name is required.';
    if (!captainEmail.trim().includes('@')) return 'A valid captain email is required.';
    if (captainPhone.trim().length < 7) return 'A valid captain phone number is required.';

    const mode = selectedTour?.gameMode || 'Squad';
    const requiredCount = mode === 'Solo' ? 1 : mode === 'Duo' ? 2 : 4;
    for (let i = 0; i < requiredCount; i++) {
      if (!players[i].name.trim()) return `Enter Player ${i + 1} name.`;
      const uid = players[i].freeFireUid.trim();
      if (uid.length < 5 || !/^[0-9]+$/.test(uid)) {
        return `Enter a valid numeric Free Fire UID (min 5 digits) for Player ${i + 1}.`;
      }
    }
    const subUid = players[4].freeFireUid.trim();
    if (subUid && (subUid.length < 5 || !/^[0-9]+$/.test(subUid))) {
      return 'Substitute Free Fire UID must be numeric (min 5 digits).';
    }
    return null;
  };

  const validatePaymentDetails = (): string | null => {
    if (!selectedTour || selectedTour.entryFee === 0) return null;
    if (!qrDoc) {
      return 'Tournament UPI QR code is not enabled yet. Please contact the administrator.';
    }
    const cleaned = normalizeUtr(utrNumber);
    if (cleaned.length < 6 || cleaned.length > 64) {
      return 'Enter a valid UTR / UPI Transaction ID (6–64 alphanumeric characters).';
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return 'Enter a valid payment amount greater than zero.';
    }
    if (!paymentDate) return 'Select the payment date.';
    if (!paymentTime) return 'Select the payment time.';
    if (!screenshotDataUrl) return 'Payment screenshot is mandatory for manual UPI QR verification.';
    return null;
  };

  const goNextFromTeam = () => {
    setError('');
    const err = validateTeamDetails();
    if (err) {
      setError(err);
      return;
    }
    if (selectedTour && selectedTour.entryFee === 0) {
      setStep(5);
    } else {
      setStep(3);
    }
  };

  const goNextFromPaymentProof = () => {
    setError('');
    const err = validatePaymentDetails();
    if (err) {
      setError(err);
      return;
    }
    setStep(5);
  };

  const notifyAdmin = async (title: string, message: string, category: string) => {
    try {
      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        recipientUid: 'admin',
        recipientRole: 'admin',
        title: title.slice(0, 140),
        message: message.slice(0, 750),
        category,
        read: false,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('Admin alert warning:', err);
    }
  };

  const notifyPlayer = async (uid: string, title: string, message: string, category: string) => {
    try {
      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        recipientUid: uid,
        recipientRole: 'player',
        title: title.slice(0, 140),
        message: message.slice(0, 750),
        category,
        read: false,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('Player notification warning:', err);
    }
  };

  const handleFinalSubmit = async () => {
    if (submittingRef.current) return; // Prevent double-click duplicate registrations
    if (!user || !profile || !selectedTour) return;

    setError('');
    setNotice('');

    const teamErr = validateTeamDetails();
    if (teamErr) {
      setError(teamErr);
      setStep(2);
      return;
    }
    const payErr = validatePaymentDetails();
    if (payErr) {
      setError(payErr);
      setStep(4);
      return;
    }

    // Check tournament open & slot availability
    const slotsLeft = Math.max(0, selectedTour.maxTeams - (selectedTour.registeredCount || 0));
    if (selectedTour.status === 'Cancelled' || selectedTour.status === 'Completed' || selectedTour.status === 'Registration Closed') {
      setError(`Registration is not open for ${selectedTour.name} (${selectedTour.status}).`);
      return;
    }
    if (slotsLeft <= 0) {
      setError(`${selectedTour.name} is full. No available slots remain.`);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    const now = new Date().toISOString();

    try {
      setSubmitStage('Saving team profile...');
      // Ensure team exists or update selected team details
      let teamId = useExistingTeamId !== 'new' ? useExistingTeamId : makeSafeId('team');
      const cleanedRoster = players
        .filter((p) => p.name.trim() && p.freeFireUid.trim())
        .map((p) => ({
          slot: p.slot,
          name: p.name.trim().slice(0, 60),
          freeFireUid: p.freeFireUid.trim().slice(0, 24),
          isSubstitute: Boolean(p.isSubstitute),
        }));

      const existingTeam = teams.find((t) => t.id === teamId);
      if (existingTeam) {
        await updateDoc(doc(db, 'teams', teamId), {
          name: teamName.trim().slice(0, 60),
          logoUrl: teamLogoUrl.slice(0, 950000),
          captainName: captainName.trim().slice(0, 80),
          captainEmail: captainEmail.trim().slice(0, 160),
          captainPhone: captainPhone.trim().slice(0, 24),
          roster: cleanedRoster,
          memberUids: Array.from(new Set([...(existingTeam.memberUids || []), user.uid])).slice(0, 5),
          updatedAt: now,
        });
      } else {
        const teamCode = `TM-${Math.floor(1000 + Math.random() * 9000)}`;
        await setDoc(doc(db, 'teams', teamId), {
          teamCode,
          name: teamName.trim().slice(0, 60),
          logoUrl: teamLogoUrl.slice(0, 950000),
          captainUid: user.uid,
          captainName: captainName.trim().slice(0, 80),
          captainEmail: captainEmail.trim().slice(0, 160),
          captainPhone: captainPhone.trim().slice(0, 24),
          roster: cleanedRoster,
          memberUids: [user.uid],
          status: 'Active',
          matchesPlayed: 0,
          booyahs: 0,
          totalKills: 0,
          totalPoints: 0,
          createdAt: now,
          updatedAt: now,
        });
      }

      // Check duplicate registration for this tournament & team
      const alreadyReg = regs.find(
        (r) =>
          r.tournamentId === selectedTour.id &&
          r.teamId === teamId &&
          r.approvalStatus !== 'Cancelled' &&
          r.approvalStatus !== 'Rejected' &&
          r.approvalStatus !== 'Payment Rejected',
      );
      if (alreadyReg) {
        throw new Error(
          `Your squad "${teamName}" is already registered for ${selectedTour.name} (${alreadyReg.registrationCode}).`,
        );
      }

      const regId = makeSafeId('reg');
      const regCode = `GHL-${Date.now().toString(36).toUpperCase().slice(-4)}${Math.floor(10 + Math.random() * 89)}`;

      // FREE ENTRY TOURNAMENT
      if (selectedTour.entryFee === 0) {
        await setDoc(doc(db, 'tournamentRegistrations', regId), {
          registrationCode: regCode,
          tournamentId: selectedTour.id,
          tournamentName: selectedTour.name,
          teamId,
          teamName: teamName.trim().slice(0, 60),
          captainUid: user.uid,
          captainName: captainName.trim().slice(0, 80),
          captainEmail: captainEmail.trim().slice(0, 160),
          captainPhone: captainPhone.trim().slice(0, 24),
          entryFee: 0,
          paymentMethod: 'free',
          paymentStatus: 'Pending',
          approvalStatus: 'Submitted',
          createdAt: now,
          updatedAt: now,
        });

        await notifyAdmin(
          `New Team Registration — ${selectedTour.name}`,
          `Squad "${teamName}" (${regCode}) submitted a free entry registration for ${selectedTour.name}.`,
          'Registration',
        );

        setResultSummary({
          registrationCode: regCode,
          submissionCode: 'FREE-ENTRY',
          paymentStatus: 'Pending',
          approvalStatus: 'Submitted',
          isFree: true,
        });
        await load();
        return;
      }

      // PAID MANUAL UPI QR TOURNAMENT + AI OCR UTR COMPARISON
      const cleanedUtr = normalizeUtr(utrNumber);
      const parsedAmount = Number(amount);

      setSubmitStage('Checking duplicate transaction ID...');
      const utrSnap = await getDoc(doc(db, 'utrIndex', cleanedUtr));
      if (utrSnap.exists()) {
        await notifyAdmin(
          `Duplicate UTR Attempt — ${selectedTour.name}`,
          `Player ${captainName} (${teamName}) attempted to reuse UTR "${cleanedUtr}" for ${selectedTour.name}. Submission blocked.`,
          'Security',
        );
        throw new Error('THIS TRANSACTION ID HAS ALREADY BEEN USED');
      }

      setSubmitStage('Uploading payment screenshot & running AI UTR OCR...');
      const idToken = await getIdToken();
      if (!idToken) throw new Error('Authentication session expired. Please sign in again.');

      let ocrResult: OcrVerificationResponse | null = null;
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
        // Fallback strictly to Manual Review (never fake a match or auto-reject!)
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
          ocrNotes: ocrErr instanceof Error ? `OCR unavailable (${ocrErr.message}). Sent to admin manual review.` : 'OCR unavailable. Sent to admin manual review.',
          processedAt: now,
        };
      }

      const subId = makeSafeId('psub');
      const subCode = `PAYSUB-${Date.now().toString(36).toUpperCase().slice(-5)}-${Math.floor(100 + Math.random() * 900)}`;
      const payId = makeSafeId('pay');

      const finalSubStatus = ocrResult.suggestedPaymentStatus;
      const finalRegPayStatus = ocrResult.suggestedRegistrationPaymentStatus;
      const finalRegApprovalStatus = ocrResult.suggestedRegistrationApprovalStatus;
      const adminStatus = finalSubStatus === 'Rejected' ? 'Rejected' : 'Pending';

      setSubmitStage('Saving registration & payment records...');
      await setDoc(doc(db, 'paymentScreenshots', subId), {
        submissionId: subId,
        userId: user.uid,
        imageDataUrl: screenshotDataUrl,
        mimeType: screenshotMimeType,
        fileName: screenshotFileName || 'payment-proof.webp',
        uploadedAt: now,
      });

      // Only lock UTR index if NOT auto-rejected so player can resubmit corrected UTR if needed
      if (finalSubStatus !== 'Rejected') {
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
        playerName: captainName.trim().slice(0, 80),
        playerEmail: captainEmail.trim().slice(0, 160),
        teamId,
        teamName: teamName.trim().slice(0, 60),
        tournamentId: selectedTour.id,
        tournamentName: selectedTour.name,
        registrationId: regId,
        paymentId: payId,
        utrNumber: cleanedUtr,
        extractedUtr: (ocrResult.extractedUtr || '').slice(0, 64),
        expectedAmount: selectedTour.entryFee,
        extractedAmount: ocrResult.extractedAmount ?? null,
        amount: parsedAmount,
        amountMatch: ocrResult.amountMatch,
        paymentDate,
        paymentTime,
        screenshotFileName: (screenshotFileName || 'payment-proof.webp').slice(0, 100),
        ocrStatus: ocrResult.matchStatus === 'UNREADABLE' ? 'unreadable' : 'completed',
        ocrConfidence: ocrResult.confidence,
        ocrConfidenceScore: ocrResult.confidenceScore,
        utrMatchStatus: ocrResult.matchStatus,
        ocrNotes: ocrResult.ocrNotes.slice(0, 600),
        ocrProcessedAt: ocrResult.processedAt,
        status: finalSubStatus,
        adminStatus,
        ...(finalSubStatus === 'Rejected' ? { rejectionReason: ocrResult.ocrNotes.slice(0, 500) } : {}),
        createdAt: now,
        updatedAt: now,
      });

      await setDoc(doc(db, 'tournamentRegistrations', regId), {
        registrationCode: regCode,
        tournamentId: selectedTour.id,
        tournamentName: selectedTour.name,
        teamId,
        teamName: teamName.trim().slice(0, 60),
        captainUid: user.uid,
        captainName: captainName.trim().slice(0, 80),
        captainEmail: captainEmail.trim().slice(0, 160),
        captainPhone: captainPhone.trim().slice(0, 24),
        entryFee: selectedTour.entryFee,
        paymentMethod: 'qr',
        paymentStatus: finalRegPayStatus,
        paymentId: payId,
        submissionId: subId,
        approvalStatus: finalRegApprovalStatus,
        ...(finalSubStatus === 'Rejected' ? { rejectionReason: ocrResult.ocrNotes.slice(0, 500) } : {}),
        createdAt: now,
        updatedAt: now,
      });

      await setDoc(doc(db, 'payments', payId), {
        transactionId: cleanedUtr,
        registrationId: regId,
        submissionId: subId,
        tournamentId: selectedTour.id,
        tournamentName: selectedTour.name,
        teamId,
        teamName: teamName.trim().slice(0, 60),
        payerUid: user.uid,
        payerName: captainName.trim().slice(0, 80),
        amount: parsedAmount,
        currency: 'INR',
        method: 'UPI QR',
        channel: 'qr',
        utrNumber: cleanedUtr,
        status: finalSubStatus,
        verified: false,
        createdAt: now,
      });

      // Notify Admin based on OCR outcome
      const alertTitle =
        finalSubStatus === 'Rejected'
          ? `UTR Mismatch Auto-Rejected — ${selectedTour.name}`
          : finalSubStatus === 'Amount Mismatch'
            ? `Amount Mismatch Review — ${selectedTour.name}`
            : finalSubStatus === 'Manual Review'
              ? `Manual Review Required — ${selectedTour.name}`
              : `New Payment (UTR Matched) — ${selectedTour.name}`;
      await notifyAdmin(
        alertTitle,
        `Squad "${teamName}" (${regCode} / ${subCode}) submitted ${formatINR(parsedAmount)} (Fee ${formatINR(selectedTour.entryFee)}). Entered UTR: ${cleanedUtr}, OCR: ${ocrResult.extractedUtr || 'Unreadable'} (${ocrResult.confidenceScore}%).`,
        'Payment',
      );

      // Keep notification record for player if supported
      if (user.uid) {
        await notifyPlayer(
          user.uid,
          `Registration Submitted — ${selectedTour.name}`,
          `Squad "${teamName}" (${regCode}) status: ${finalSubStatus}.`,
          'Payment',
        );
      }

      setResultSummary({
        registrationCode: regCode,
        submissionCode: subCode,
        paymentStatus: finalSubStatus,
        approvalStatus: finalRegApprovalStatus,
        ocr: ocrResult,
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete team registration.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      setSubmitStage('');
    }
  };

  const resetWizard = () => {
    setSelectedTour(null);
    setStep(1);
    setQrDoc(null);
    setUtrNumber('');
    setScreenshotDataUrl('');
    setScreenshotFileName('');
    setUploadProgress(0);
    setResultSummary(null);
    setError('');
    setNotice('');
  };

  const existingRegForSelected = useMemo(() => {
    if (!selectedTour || useExistingTeamId === 'new') return null;
    return regs.find(
      (r) => r.tournamentId === selectedTour.id && r.teamId === useExistingTeamId && r.approvalStatus !== 'Cancelled',
    );
  }, [regs, selectedTour, useExistingTeamId]);

  return (
    <PlayerLayout title="Register Team & Join Tournament">
      <div className="space-y-6">
        {notice && (
          <div className="p-3.5 rounded-lg bg-[#F5B82E]/15 border border-[#F5B82E]/30 text-sm text-[#FDE68A]">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/35 text-sm text-[#FCA5A5] flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Stepper Bar */}
        {selectedTour && !resultSummary && (
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="text-xs text-[#A1A1AA]">
                Registering for <span className="text-[#F5B82E] font-semibold">{selectedTour.name}</span> · Entry:{' '}
                <span className="font-mono text-[#F5F5F7]">
                  {selectedTour.entryFee === 0 ? 'Free' : formatINR(selectedTour.entryFee)}
                </span>
              </div>
              <button
                type="button"
                onClick={resetWizard}
                className="text-xs text-[#A1A1AA] hover:text-[#F5B82E]"
              >
                Change Tournament
              </button>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {STEP_LABELS.map((s) => {
                const active = step === s.num;
                const done = step > s.num;
                return (
                  <div
                    key={s.num}
                    className={`rounded-lg px-2.5 py-2 border text-center transition-colors ${
                      active
                        ? 'bg-[#F5B82E]/15 border-[#F5B82E] text-[#F5B82E]'
                        : done
                          ? 'bg-[#16A34A]/10 border-[#4ADE80]/40 text-[#4ADE80]'
                          : 'bg-[#08080A] border-[#27272F] text-[#71717A]'
                    }`}
                  >
                    <div className="font-mono text-[10px] font-bold">STEP {s.num}</div>
                    <div className="text-[11px] font-semibold truncate">{s.title}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* RESULT SUMMARY SCREEN */}
        {resultSummary && selectedTour && (
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl p-8 max-w-2xl mx-auto space-y-6">
            <div className="flex items-start gap-4">
              {resultSummary.paymentStatus === 'Rejected' ? (
                <div className="p-3 rounded-xl bg-[#DC2626]/15 text-[#EF4444]">
                  <XCircle className="w-8 h-8" />
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-[#F5B82E]/15 text-[#F5B82E]">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
              )}
              <div>
                <h2 className="font-display text-3xl font-bold text-[#F5F5F7]">
                  {resultSummary.paymentStatus === 'Rejected'
                    ? 'PAYMENT AUTO-REJECTED (UTR MISMATCH)'
                    : resultSummary.isFree
                      ? 'TEAM REGISTRATION SUBMITTED'
                      : resultSummary.paymentStatus === 'Pending Admin Approval'
                        ? 'UTR MATCHED — PENDING ADMIN APPROVAL'
                        : resultSummary.paymentStatus === 'Amount Mismatch'
                          ? 'AMOUNT MISMATCH — FLAGGED FOR REVIEW'
                          : 'SENT FOR MANUAL ADMIN REVIEW'}
                </h2>
                <p className="text-sm text-[#A1A1AA] mt-1">
                  {selectedTour.name} · Squad: <strong className="text-[#F5F5F7]">{teamName}</strong>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-[#08080A] border border-[#27272F] rounded-xl p-4 text-xs">
              <div>
                <div className="text-[#71717A]">Registration ID</div>
                <div className="font-mono text-base font-bold text-[#F5B82E] mt-0.5">{resultSummary.registrationCode}</div>
              </div>
              <div>
                <div className="text-[#71717A]">Payment Submission ID</div>
                <div className="font-mono text-base font-bold text-[#F5F5F7] mt-0.5">{resultSummary.submissionCode}</div>
              </div>
              <div>
                <div className="text-[#71717A]">Payment Status</div>
                <div
                  className={`font-semibold mt-0.5 ${
                    resultSummary.paymentStatus === 'Rejected' ? 'text-[#EF4444]' : 'text-[#F5B82E]'
                  }`}
                >
                  {resultSummary.paymentStatus}
                </div>
              </div>
              <div>
                <div className="text-[#71717A]">Registration Status</div>
                <div className="font-semibold text-[#D4D4D8] mt-0.5">{resultSummary.approvalStatus}</div>
              </div>
            </div>

            {resultSummary.ocr && (
              <div className="bg-[#0C0C0F] border border-[#27272F] rounded-xl p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#F5F5F7] inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#F5B82E]" /> OCR UTR Comparison Result
                  </span>
                  <span className="font-mono text-[#A1A1AA]">
                    Confidence: {resultSummary.ocr.confidence.toUpperCase()} ({resultSummary.ocr.confidenceScore}%)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#1E1E25]">
                  <div>
                    <div className="text-[#71717A]">Entered UTR</div>
                    <div className="font-mono text-[#F5F5F7]">{resultSummary.ocr.normalizedEntered}</div>
                  </div>
                  <div>
                    <div className="text-[#71717A]">Screenshot Extracted UTR</div>
                    <div className="font-mono text-[#F5B82E]">
                      {resultSummary.ocr.normalizedExtracted || 'Unreadable'}
                    </div>
                  </div>
                </div>
                <p className="text-[#A1A1AA] pt-1 leading-relaxed">{resultSummary.ocr.ocrNotes}</p>
                <p className="text-[11px] text-[#71717A]">
                  Note: Matching UTR text alone does not confirm funds received. Final confirmation happens strictly after admin approval.
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/player/my-tournaments"
                className="px-5 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B]"
              >
                View My Registrations
              </Link>
              <Link
                to="/player/payments"
                className="px-5 py-2.5 bg-[#17171C] border border-[#27272F] text-[#F5F5F7] font-semibold text-sm rounded-lg hover:border-[#F5B82E]"
              >
                Payment History
              </Link>
              <button
                type="button"
                onClick={resetWizard}
                className="px-5 py-2.5 border border-[#27272F] text-[#A1A1AA] text-sm rounded-lg hover:text-white"
              >
                Browse More Tournaments
              </button>
            </div>
          </div>
        )}

        {/* STEP 1: SELECT TOURNAMENT */}
        {!resultSummary && step === 1 && (
          <div className="space-y-4">
            {loading ? (
              <div className="py-12 text-center text-sm text-[#71717A]">Loading tournaments...</div>
            ) : tournaments.length === 0 ? (
              <div className="bg-[#111114] border border-[#27272F] rounded-xl p-10 text-center text-sm text-[#71717A]">
                No tournaments are published right now.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {tournaments.map((t) => {
                  const slotsLeft = Math.max(0, t.maxTeams - (t.registeredCount || 0));
                  const myReg = regs.find((r) => r.tournamentId === t.id && r.approvalStatus !== 'Cancelled');
                  const closed =
                    t.status === 'Cancelled' || t.status === 'Completed' || t.status === 'Registration Closed' || slotsLeft <= 0;
                  return (
                    <div key={t.id} className="bg-[#111114] border border-[#27272F] rounded-xl overflow-hidden flex flex-col">
                      <div className="aspect-[16/9] bg-[#17171C] relative">
                        <img
                          src={getTournamentBanner(t.bannerUrl, t.maps)}
                          alt={t.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute top-3 left-3 px-2.5 py-1 rounded bg-black/75 border border-[#F5B82E]/40 text-[11px] font-semibold text-[#F5B82E]">
                          {t.status} · {t.gameMode || 'Squad'}
                        </div>
                      </div>
                      <div className="p-5 flex-1 flex flex-col space-y-3">
                        <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">{t.name}</h3>
                        <div className="grid grid-cols-2 gap-3 py-3 border-y border-[#1E1E25] text-sm">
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
                        <div className="space-y-1 text-xs text-[#A1A1AA]">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> Date</span>
                            <span>{formatDate(t.tournamentDate)}</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span>Deadline</span>
                            <span>{formatDate(t.registrationCloseDate || t.tournamentDate)}</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" /> Slots Available</span>
                            <span className="font-mono text-[#F5F5F7]">{slotsLeft} / {t.maxTeams}</span>
                          </div>
                        </div>

                        {t.rules && (
                          <p className="text-[11px] text-[#71717A] line-clamp-2 whitespace-pre-line">{t.rules}</p>
                        )}

                        <div className="mt-auto pt-2 space-y-2">
                          {myReg && (
                            <div className="text-[11px] text-[#F5B82E] bg-[#F5B82E]/10 border border-[#F5B82E]/30 rounded-lg px-3 py-2">
                              Already registered ({myReg.teamName}): {myReg.approvalStatus} · {myReg.paymentStatus}
                            </div>
                          )}
                          <button
                            type="button"
                            disabled={closed}
                            onClick={() => void selectTournament(t)}
                            className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] disabled:opacity-45"
                          >
                            {closed ? 'Registration Unavailable' : 'Select & Register Team'} <ArrowRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* STEP 2: TEAM DETAILS */}
        {!resultSummary && selectedTour && step === 2 && (
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-3xl font-bold text-[#F5F5F7]">Step 2: Team Details</h2>
                <p className="text-xs text-[#A1A1AA]">
                  Enter squad identity, captain contact details, and Free Fire UIDs for {selectedTour.name}.
                </p>
              </div>
              {teams.length > 0 && (
                <div className="flex items-center gap-2">
                  <select
                    value={useExistingTeamId}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'new') resetToNewTeam();
                      else {
                        const found = teams.find((t) => t.id === val);
                        if (found) prefillTeam(found);
                      }
                    }}
                    className="px-3.5 py-2 bg-[#08080A] border border-[#27272F] rounded-lg text-xs text-[#F5F5F7]"
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>Use Saved Squad: {t.name}</option>
                    ))}
                    <option value="new">+ Create New Squad</option>
                  </select>
                </div>
              )}
            </div>

            {existingRegForSelected && (
              <div className="p-3 rounded-lg bg-[#FB923C]/10 border border-[#FB923C]/35 text-xs text-[#FED7AA]">
                This squad already has a registration for {selectedTour.name} ({existingRegForSelected.registrationCode} ·{' '}
                {existingRegForSelected.paymentStatus}).
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Team Name *</label>
                <input
                  required
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="e.g. Phoenix Esports"
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Team Logo (Optional)</label>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
                <div className="flex items-center gap-3">
                  {teamLogoUrl && (
                    <img src={teamLogoUrl} alt="Team logo" className="w-10 h-10 rounded-lg object-cover border border-[#27272F]" />
                  )}
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 bg-[#17171C] border border-[#27272F] rounded-lg text-xs hover:border-[#F5B82E]"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#F5B82E]" /> {teamLogoUrl ? 'Change Logo' : 'Upload Logo'}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Captain Name *</label>
                <input
                  required
                  value={captainName}
                  onChange={(e) => setCaptainName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Captain Email *</label>
                <input
                  required
                  type="email"
                  value={captainEmail}
                  onChange={(e) => setCaptainEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Captain Phone *</label>
                <input
                  required
                  value={captainPhone}
                  onChange={(e) => setCaptainPhone(e.target.value)}
                  placeholder="+91 9876543210"
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold text-[#F5B82E] uppercase tracking-wider">Squad Roster &amp; Free Fire UIDs</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {players.map((p, idx) => (
                  <div key={p.slot} className="bg-[#08080A] border border-[#27272F] rounded-xl p-3.5 space-y-2">
                    <div className="text-[11px] font-semibold text-[#A1A1AA]">{p.slot}</div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={p.name}
                        onChange={(e) => updatePlayer(idx, 'name', e.target.value)}
                        placeholder="In-game name"
                        className="px-3 py-2 bg-[#111114] border border-[#27272F] rounded-lg text-xs"
                      />
                      <input
                        value={p.freeFireUid}
                        onChange={(e) => updatePlayer(idx, 'freeFireUid', e.target.value.replace(/[^0-9]/g, ''))}
                        placeholder="Free Fire UID"
                        className="px-3 py-2 bg-[#111114] border border-[#27272F] rounded-lg text-xs font-mono"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-[#27272F]">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-[#27272F] rounded-lg text-xs text-[#D4D4D8] hover:text-white"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Tournaments
              </button>
              <button
                type="button"
                onClick={goNextFromTeam}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B]"
              >
                {selectedTour.entryFee === 0 ? 'Review Registration' : 'Continue to QR Payment'} <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: TOURNAMENT UPI QR PAYMENT */}
        {!resultSummary && selectedTour && step === 3 && (
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl p-6 space-y-6 max-w-3xl mx-auto">
            <div className="flex items-center gap-2.5">
              <QrCode className="w-6 h-6 text-[#F5B82E]" />
              <div>
                <h2 className="font-display text-3xl font-bold text-[#F5F5F7]">Step 3: Scan &amp; Pay Entry Fee</h2>
                <p className="text-xs text-[#A1A1AA]">
                  Pay the exact tournament fee using PhonePe, Google Pay, Paytm, or any UPI app.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 bg-[#08080A] border border-[#27272F] rounded-xl p-4 text-xs">
              <div>
                <div className="text-[#71717A]">Tournament</div>
                <div className="font-semibold text-[#F5F5F7] mt-0.5">{selectedTour.name}</div>
              </div>
              <div>
                <div className="text-[#71717A]">Squad</div>
                <div className="font-semibold text-[#F5F5F7] mt-0.5">{teamName}</div>
              </div>
              <div>
                <div className="text-[#71717A]">Entry Fee</div>
                <div className="font-mono text-lg font-bold text-[#F5B82E] mt-0.5">{formatINR(selectedTour.entryFee)}</div>
              </div>
            </div>

            {loadingQr ? (
              <div className="py-12 text-center text-xs text-[#71717A]">Loading tournament UPI QR code...</div>
            ) : qrDoc ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                <div className="flex flex-col items-center space-y-3">
                  <div className="bg-white p-4 rounded-2xl">
                    <img
                      src={qrDoc.imageDataUrl}
                      alt={qrDoc.title}
                      className="w-60 h-60 object-contain"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFullQrModal(true)}
                      className="px-3 py-1.5 text-xs bg-[#17171C] border border-[#27272F] rounded-lg hover:border-[#F5B82E]"
                    >
                      View Full Size
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadDataUrl(qrDoc.imageDataUrl, `gh-leagues-qr-${selectedTour.id}.png`)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs bg-[#17171C] border border-[#27272F] rounded-lg hover:border-[#F5B82E]"
                    >
                      <Download className="w-3 h-3 text-[#F5B82E]" /> Download QR
                    </button>
                  </div>
                </div>

                <div className="space-y-4 text-xs">
                  <div>
                    <div className="text-[#71717A]">QR Title</div>
                    <div className="text-sm font-semibold text-[#F5B82E] mt-0.5">{qrDoc.title}</div>
                  </div>
                  {qrDoc.upiId && (
                    <div className="bg-[#08080A] border border-[#27272F] rounded-lg p-3 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] text-[#71717A]">UPI ID</div>
                        <div className="font-mono text-sm text-[#F5F5F7]">{qrDoc.upiId}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(qrDoc.upiId || '');
                          setCopiedUpi(true);
                          setTimeout(() => setCopiedUpi(false), 1800);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#17171C] border border-[#27272F] rounded text-[#F5B82E]"
                      >
                        <Copy className="w-3 h-3" /> {copiedUpi ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}
                  <div className="bg-[#0C0C0F] border border-[#1E1E25] rounded-lg p-3.5 text-[#A1A1AA] whitespace-pre-line leading-relaxed">
                    {qrDoc.instructions ||
                      '1. Scan this QR code with any UPI app.\n2. Pay the exact entry fee.\n3. Take a clear screenshot showing the UTR / UPI Ref No. and amount.\n4. Return here and proceed to Step 4.'}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 rounded-xl border border-dashed border-[#DC2626]/40 bg-[#DC2626]/10 text-center space-y-2">
                <p className="text-sm font-semibold text-[#FCA5A5]">UPI QR Code Not Published Yet</p>
                <p className="text-xs text-[#A1A1AA]">
                  Please ask the tournament administrator to upload a UPI QR code for {selectedTour.name}.
                </p>
              </div>
            )}

            <div className="flex items-center justify-between pt-4 border-t border-[#27272F]">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-[#27272F] rounded-lg text-xs text-[#D4D4D8]"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Edit Team
              </button>
              <button
                type="button"
                disabled={!qrDoc}
                onClick={() => setStep(4)}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] disabled:opacity-45"
              >
                I Have Paid — Enter Payment Details <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: PAYMENT DETAILS & SCREENSHOT */}
        {!resultSummary && selectedTour && step === 4 && (
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl p-6 space-y-6 max-w-3xl mx-auto">
            <div>
              <h2 className="font-display text-3xl font-bold text-[#F5F5F7]">Step 4: Payment Details &amp; Screenshot</h2>
              <p className="text-xs text-[#A1A1AA]">
                Our automated OCR system compares your entered UTR with the uploaded payment screenshot before routing it to admin approval.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">UTR / UPI Transaction ID *</label>
                <input
                  required
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value)}
                  placeholder="e.g. 421839405812"
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">
                  Payment Amount (INR) * <span className="text-[#F5B82E]">(Fee: {formatINR(selectedTour.entryFee)})</span>
                </label>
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
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Payment Date *</label>
                <input
                  required
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Payment Time *</label>
                <input
                  required
                  type="time"
                  value={paymentTime}
                  onChange={(e) => setPaymentTime(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
                />
              </div>
            </div>

            <div className="space-y-3">
              <label className="block text-xs text-[#A1A1AA]">
                Payment Screenshot * (PNG, JPG, JPEG, WEBP · Max 10 MB)
              </label>
              <input
                ref={shotInputRef}
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp"
                onChange={handleScreenshotChange}
                className="hidden"
              />
              {screenshotDataUrl ? (
                <div className="bg-[#08080A] border border-[#27272F] rounded-xl p-4 space-y-3">
                  <img
                    src={screenshotDataUrl}
                    alt="Payment screenshot preview"
                    className="max-h-72 mx-auto rounded-lg object-contain border border-[#1E1E25]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[#A1A1AA] truncate max-w-[240px]">{screenshotFileName}</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => shotInputRef.current?.click()}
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
                  disabled={processingImg}
                  onClick={() => shotInputRef.current?.click()}
                  className="w-full py-10 px-6 rounded-xl border border-dashed border-[#3F3F46] bg-[#08080A] hover:border-[#F5B82E] transition-colors flex flex-col items-center gap-2 text-center"
                >
                  <Upload className="w-7 h-7 text-[#F5B82E]" />
                  <span className="text-sm font-medium text-[#F5F5F7]">
                    {processingImg ? 'Optimizing screenshot...' : 'Upload Payment Screenshot'}
                  </span>
                  <span className="text-xs text-[#71717A]">
                    Ensure UTR / UPI Reference ID, amount, and date are sharp and fully visible.
                  </span>
                </button>
              )}

              {uploadProgress > 0 && uploadProgress < 100 && (
                <div className="space-y-1">
                  <div className="h-1.5 bg-[#1E1E25] rounded-full overflow-hidden">
                    <div className="h-full bg-[#F5B82E] transition-all" style={{ width: `${uploadProgress}%` }} />
                  </div>
                  <div className="text-[11px] text-[#A1A1AA] font-mono">Uploading {uploadProgress}%</div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-[#27272F]">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-[#27272F] rounded-lg text-xs text-[#D4D4D8]"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to QR
              </button>
              <button
                type="button"
                onClick={goNextFromPaymentProof}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B]"
              >
                Review &amp; Submit <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 5: REVIEW & SUBMIT */}
        {!resultSummary && selectedTour && step === 5 && (
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl p-6 space-y-6 max-w-3xl mx-auto">
            <div>
              <h2 className="font-display text-3xl font-bold text-[#F5F5F7]">Step 5: Review &amp; Submit</h2>
              <p className="text-xs text-[#A1A1AA]">
                Confirm all details below. Submitting runs instant UTR OCR verification and locks in your review queue entry.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="bg-[#08080A] border border-[#27272F] rounded-xl p-4 space-y-2">
                <div className="text-[#F5B82E] font-semibold uppercase tracking-wider">Tournament &amp; Team</div>
                <div className="flex justify-between"><span className="text-[#71717A]">Tournament</span><span className="font-semibold">{selectedTour.name}</span></div>
                <div className="flex justify-between"><span className="text-[#71717A]">Team Name</span><span className="font-semibold">{teamName}</span></div>
                <div className="flex justify-between"><span className="text-[#71717A]">Captain</span><span>{captainName}</span></div>
                <div className="flex justify-between"><span className="text-[#71717A]">Contact</span><span>{captainPhone}</span></div>
                <div className="flex justify-between"><span className="text-[#71717A]">Roster Size</span><span>{players.filter((p) => p.name.trim() && p.freeFireUid.trim()).length} players</span></div>
              </div>

              <div className="bg-[#08080A] border border-[#27272F] rounded-xl p-4 space-y-2">
                <div className="text-[#F5B82E] font-semibold uppercase tracking-wider">Payment Summary</div>
                {selectedTour.entryFee === 0 ? (
                  <div className="text-[#4ADE80] font-semibold pt-2">Free Entry Tournament</div>
                ) : (
                  <>
                    <div className="flex justify-between"><span className="text-[#71717A]">Entry Fee</span><span className="font-mono">{formatINR(selectedTour.entryFee)}</span></div>
                    <div className="flex justify-between"><span className="text-[#71717A]">Submitted Amount</span><span className="font-mono font-bold text-[#F5B82E]">{formatINR(Number(amount))}</span></div>
                    <div className="flex justify-between"><span className="text-[#71717A]">UTR / Ref ID</span><span className="font-mono">{normalizeUtr(utrNumber)}</span></div>
                    <div className="flex justify-between"><span className="text-[#71717A]">Payment Time</span><span>{paymentDate} {paymentTime}</span></div>
                    <div className="flex justify-between"><span className="text-[#71717A]">Screenshot</span><span className="text-[#4ADE80]">Attached</span></div>
                  </>
                )}
              </div>
            </div>

            {submitting && (
              <div className="p-4 rounded-xl bg-[#F5B82E]/10 border border-[#F5B82E]/35 text-xs text-[#FDE68A] font-medium">
                {submitStage || 'Submitting team registration and verifying payment proof...'}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#27272F]">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep(selectedTour.entryFee === 0 ? 2 : 4)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-[#27272F] rounded-lg text-xs text-[#D4D4D8] disabled:opacity-40"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleFinalSubmit()}
                className="px-7 py-3 bg-[#DC2626] hover:bg-[#B91C1C] text-white font-display text-lg font-bold tracking-wider rounded-lg transition-colors disabled:opacity-45"
              >
                {submitting ? 'PROCESSING...' : 'SUBMIT TEAM REGISTRATION AND PAYMENT'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Full QR Modal */}
      {fullQrModal && qrDoc && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl p-6 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold">{qrDoc.title}</h3>
              <button type="button" onClick={() => setFullQrModal(false)} className="p-1 text-[#A1A1AA] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-white p-4 rounded-xl flex justify-center">
              <img src={qrDoc.imageDataUrl} alt={qrDoc.title} className="w-72 h-72 object-contain" />
            </div>
          </div>
        </div>
      )}
    </PlayerLayout>
  );
}
