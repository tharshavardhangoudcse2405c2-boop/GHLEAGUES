import {
  collection,
  deleteDoc,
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
  AlertCircle,
  CheckCircle2,
  Eye,
  Megaphone,
  Pencil,
  Plus,
  QrCode,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ConfirmModal } from '../../components/ConfirmModal';
import { OrganizerLayout } from '../../components/OrganizerLayout';
import { useAuth } from '../../context/AuthContext';
import { db, makeSafeId } from '../../lib/firebase';
import { prepareUploadedImage } from '../../lib/media';
import { logOrganizerAction } from '../../lib/organizerAudit';
import { formatDate, formatINR } from '../../lib/scoring';
import type {
  Announcement,
  FreeFireMap,
  Match,
  Tournament,
  TournamentProposal,
  TournamentQrCode,
  TournamentRegistration,
} from '../../lib/types';

type Section = 'tournaments' | 'proposals' | 'matches' | 'announcements';

const ALL_MAPS: FreeFireMap[] = ['Bermuda', 'Purgatory', 'Kalahari', 'Alpine', 'NeXTerra'];
const ANN_CATEGORIES: Announcement['category'][] = [
  'Tournament',
  'Schedule',
  'Results',
  'Winners',
  'Prize',
  'General',
];

export function OrganizerManagePage({ section }: { section: Section }) {
  const { user, profile } = useAuth();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [proposals, setProposals] = useState<TournamentProposal[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [selectedTourId, setSelectedTourId] = useState('');
  const [registrations, setRegistrations] = useState<TournamentRegistration[]>([]);
  const [loadingRegs, setLoadingRegs] = useState(false);

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Edit tournament drawer state
  const [editingTour, setEditingTour] = useState<Tournament | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editMode, setEditMode] = useState<'Squad' | 'Duo' | 'Solo' | 'Clash Squad'>('Squad');
  const [editMaps, setEditMaps] = useState<FreeFireMap[]>(['Bermuda']);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editRegOpen, setEditRegOpen] = useState('');
  const [editRegClose, setEditRegClose] = useState('');
  const [editEntryFee, setEditEntryFee] = useState(0);
  const [editPrizePool, setEditPrizePool] = useState(0);
  const [editMinTeams, setEditMinTeams] = useState(4);
  const [editMaxTeams, setEditMaxTeams] = useState(12);
  const [editMatchesCount, setEditMatchesCount] = useState(3);
  const [editRules, setEditRules] = useState('');
  const [editContact, setEditContact] = useState('');
  const [savingTour, setSavingTour] = useState(false);

  // QR modal/state
  const qrInputRef = useRef<HTMLInputElement | null>(null);
  const [qrTour, setQrTour] = useState<Tournament | null>(null);
  const [qrEnabled, setQrEnabled] = useState(true);
  const [qrTitle, setQrTitle] = useState('');
  const [qrUpiId, setQrUpiId] = useState('');
  const [qrInstructions, setQrInstructions] = useState('');
  const [qrImageDataUrl, setQrImageDataUrl] = useState('');
  const [qrFileName, setQrFileName] = useState('');
  const [qrMimeType, setQrMimeType] = useState('image/png');
  const [savingQr, setSavingQr] = useState(false);

  // Registrations view modal
  const [viewRegsTour, setViewRegsTour] = useState<Tournament | null>(null);

  // Proposal withdraw confirm
  const [withdrawTarget, setWithdrawTarget] = useState<TournamentProposal | null>(null);

  // Match schedule form
  const [matchTourId, setMatchTourId] = useState('');
  const [matchEditingId, setMatchEditingId] = useState<string | null>(null);
  const [matchNumber, setMatchNumber] = useState(1);
  const [matchMap, setMatchMap] = useState<FreeFireMap>('Bermuda');
  const [matchDate, setMatchDate] = useState('');
  const [matchTime, setMatchTime] = useState('19:30 IST');
  const [savingMatch, setSavingMatch] = useState(false);

  // Announcement form
  const [annTourId, setAnnTourId] = useState('');
  const [annEditingId, setAnnEditingId] = useState<string | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annCategory, setAnnCategory] = useState<Announcement['category']>('Tournament');
  const [savingAnn, setSavingAnn] = useState(false);
  const [deleteAnnTarget, setDeleteAnnTarget] = useState<Announcement | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    if (!user) return;
    setError('');
    try {
      const [tSnap, pSnap, aSnap] = await Promise.all([
        getDocs(query(collection(db, 'tournaments'), where('organizerId', '==', user.uid), limit(50))),
        getDocs(query(collection(db, 'tournamentProposals'), where('organizerId', '==', user.uid), limit(50))),
        getDocs(query(collection(db, 'announcements'), where('createdBy', '==', user.uid), limit(50))),
      ]);
      const myTours = tSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as Tournament)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setTournaments(myTours);
      setProposals(
        pSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as TournamentProposal)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );
      setAnnouncements(
        aSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Announcement)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );

      if (myTours.length > 0) {
        const defaultId = selectedTourId || myTours[0].id;
        setSelectedTourId(defaultId);
        if (!matchTourId) setMatchTourId(defaultId);
        if (!annTourId) setAnnTourId(defaultId);
        const ids = myTours.slice(0, 10).map((t) => t.id);
        const mSnap = await getDocs(
          query(collection(db, 'matches'), where('tournamentId', 'in', ids), limit(100)),
        );
        setMatches(
          mSnap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as Match)
            .sort((a, b) => a.matchNumber - b.matchNumber),
        );
      } else {
        setMatches([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load organizer data.');
    }
  };

  useEffect(() => {
    void loadData();
  }, [user, section]);

  const openEditTournament = (t: Tournament) => {
    setEditingTour(t);
    setEditName(t.name);
    setEditDesc(t.description || '');
    setEditMode(t.gameMode || 'Squad');
    setEditMaps(t.maps?.length ? t.maps : ['Bermuda']);
    setEditDate(t.tournamentDate ? t.tournamentDate.slice(0, 10) : '');
    setEditTime(t.matchTime || '');
    setEditRegOpen(t.registrationOpenDate || '');
    setEditRegClose(t.registrationCloseDate || '');
    setEditEntryFee(t.entryFee);
    setEditPrizePool(t.prizePool);
    setEditMinTeams(t.minTeams || 4);
    setEditMaxTeams(t.maxTeams);
    setEditMatchesCount(t.numberOfMatches || 3);
    setEditRules(t.rules || '');
    setEditContact(t.contactInfo || '');
  };

  const handleSaveTournamentEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingTour || !user) return;
    setSavingTour(true);
    setError('');
    setNotice('');
    try {
      await updateDoc(doc(db, 'tournaments', editingTour.id), {
        name: editName.trim().slice(0, 100),
        description: editDesc.trim().slice(0, 2000),
        gameMode: editMode,
        maps: editMaps.length ? editMaps : ['Bermuda'],
        registrationOpenDate: editRegOpen,
        registrationCloseDate: editRegClose,
        tournamentDate: editDate,
        matchTime: editTime.trim().slice(0, 40),
        entryFee: Math.max(0, Number(editEntryFee)),
        prizePool: Math.max(0, Number(editPrizePool)),
        minTeams: Math.min(100, Math.max(2, Number(editMinTeams))),
        maxTeams: Math.min(100, Math.max(2, Number(editMaxTeams))),
        numberOfMatches: Math.min(50, Math.max(1, Number(editMatchesCount))),
        rules: editRules.trim().slice(0, 4000),
        contactInfo: editContact.trim().slice(0, 200),
        updatedAt: new Date().toISOString(),
      });
      await logOrganizerAction(
        'UPDATE_TOURNAMENT_DETAILS',
        'tournament',
        `Updated details for "${editName.trim()}"`,
        { targetId: editingTour.id, tournamentId: editingTour.id, actorName: profile?.fullName },
      );
      setNotice(`Updated "${editName.trim()}" successfully.`);
      setEditingTour(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update tournament details.');
    } finally {
      setSavingTour(false);
    }
  };

  const openQrEditor = async (t: Tournament) => {
    setQrTour(t);
    setQrEnabled(Boolean(t.qrEnabled ?? true));
    setQrTitle(t.qrTitle || `${t.name} Official UPI`);
    setQrUpiId(t.qrUpiId || '');
    setQrInstructions(
      'Scan the QR code with any UPI app, pay the exact entry fee, copy your 12-digit UTR number, and upload the payment screenshot.',
    );
    setQrImageDataUrl('');
    setQrFileName('');
    setQrMimeType('image/png');
    try {
      const snap = await getDoc(doc(db, 'tournamentQrCodes', t.id));
      if (snap.exists()) {
        const d = snap.data() as TournamentQrCode;
        setQrEnabled(Boolean(d.enabled));
        setQrTitle(d.title || `${t.name} Official UPI`);
        setQrUpiId(d.upiId || '');
        setQrInstructions(d.instructions || '');
        setQrImageDataUrl(d.imageDataUrl || '');
        setQrFileName(d.fileName || '');
        setQrMimeType(d.mimeType || 'image/png');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load existing QR code.');
    }
  };

  const handleQrFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const prepared = await prepareUploadedImage(file, { preserveCrispQr: true });
      setQrImageDataUrl(prepared.dataUrl);
      setQrFileName(prepared.fileName);
      setQrMimeType(prepared.mimeType);
      setQrEnabled(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process QR image.');
    } finally {
      if (qrInputRef.current) qrInputRef.current.value = '';
    }
  };

  const handleSaveQr = async (e: FormEvent) => {
    e.preventDefault();
    if (!qrTour || !user) return;
    if (!qrImageDataUrl) {
      setError('Please upload a UPI QR code image first.');
      return;
    }
    setSavingQr(true);
    setError('');
    setNotice('');
    const now = new Date().toISOString();
    try {
      await setDoc(doc(db, 'tournamentQrCodes', qrTour.id), {
        tournamentId: qrTour.id,
        enabled: qrEnabled,
        title: (qrTitle.trim() || `${qrTour.name} Official UPI`).slice(0, 120),
        upiId: qrUpiId.trim().slice(0, 120),
        instructions: qrInstructions.trim().slice(0, 1000),
        imageDataUrl: qrImageDataUrl,
        fileName: (qrFileName || 'tournament-qr.png').slice(0, 100),
        mimeType: qrMimeType || 'image/png',
        updatedBy: user.uid,
        updatedAt: now,
      });
      await updateDoc(doc(db, 'tournaments', qrTour.id), {
        qrEnabled,
        qrTitle: (qrTitle.trim() || `${qrTour.name} Official UPI`).slice(0, 120),
        qrUpiId: qrUpiId.trim().slice(0, 120),
        updatedAt: now,
      });
      await logOrganizerAction(
        'UPDATE_TOURNAMENT_QR',
        'tournamentQrCode',
        `Updated UPI QR code for "${qrTour.name}" (${qrEnabled ? 'enabled' : 'disabled'})`,
        { targetId: qrTour.id, tournamentId: qrTour.id, actorName: profile?.fullName },
      );
      setNotice(`UPI QR code saved for "${qrTour.name}". Super Admin verifies all incoming payments.`);
      setQrTour(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save tournament QR code.');
    } finally {
      setSavingQr(false);
    }
  };

  const openRegistrations = async (t: Tournament) => {
    setViewRegsTour(t);
    setRegistrations([]);
    setLoadingRegs(true);
    setError('');
    try {
      const snap = await getDocs(
        query(collection(db, 'tournamentRegistrations'), where('tournamentId', '==', t.id), limit(100)),
      );
      setRegistrations(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as TournamentRegistration)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load registrations.');
    } finally {
      setLoadingRegs(false);
    }
  };

  const handleWithdrawProposal = async () => {
    if (!withdrawTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await deleteDoc(doc(db, 'tournamentProposals', withdrawTarget.id));
      await logOrganizerAction(
        'WITHDRAW_PROPOSAL',
        'tournamentProposal',
        `Withdrew pending proposal "${withdrawTarget.name}"`,
        { targetId: withdrawTarget.id, actorName: profile?.fullName },
      );
      setNotice(`Withdrew proposal "${withdrawTarget.name}".`);
      setWithdrawTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to withdraw proposal.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMatch = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const tour = tournaments.find((t) => t.id === matchTourId);
    if (!tour) {
      setError('Select an approved tournament first.');
      return;
    }
    setSavingMatch(true);
    setError('');
    setNotice('');
    const now = new Date().toISOString();
    try {
      if (matchEditingId) {
        await updateDoc(doc(db, 'matches', matchEditingId), {
          matchNumber: Math.max(1, Number(matchNumber)),
          map: matchMap,
          matchDate,
          matchTime: matchTime.trim().slice(0, 40),
          updatedAt: now,
        });
        await logOrganizerAction(
          'UPDATE_MATCH_SCHEDULE',
          'match',
          `Updated schedule for Match #${matchNumber} (${matchMap}) in "${tour.name}"`,
          { targetId: matchEditingId, tournamentId: tour.id, actorName: profile?.fullName },
        );
        setNotice(`Match #${matchNumber} schedule updated.`);
      } else {
        const mId = makeSafeId('match');
        await setDoc(doc(db, 'matches', mId), {
          tournamentId: tour.id,
          tournamentName: tour.name,
          matchNumber: Math.max(1, Number(matchNumber)),
          map: matchMap,
          matchDate,
          matchTime: matchTime.trim().slice(0, 40),
          status: 'Upcoming',
          roomPublished: false,
          createdAt: now,
          updatedAt: now,
        });
        await logOrganizerAction(
          'CREATE_MATCH_SCHEDULE',
          'match',
          `Scheduled Match #${matchNumber} (${matchMap}) for "${tour.name}"`,
          { targetId: mId, tournamentId: tour.id, actorName: profile?.fullName },
        );
        setNotice(`Match #${matchNumber} scheduled for "${tour.name}". Room ID/Password publishing is handled by Super Admin.`);
      }
      setMatchEditingId(null);
      setMatchNumber((n) => n + 1);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save match schedule.');
    } finally {
      setSavingMatch(false);
    }
  };

  const handleSaveAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!annTourId) {
      setError('Select one of your approved tournaments for this announcement.');
      return;
    }
    setSavingAnn(true);
    setError('');
    setNotice('');
    const now = new Date().toISOString();
    try {
      if (annEditingId) {
        await updateDoc(doc(db, 'announcements', annEditingId), {
          title: annTitle.trim().slice(0, 140),
          body: annBody.trim().slice(0, 2000),
          category: annCategory,
          published: true,
          updatedAt: now,
        });
        await logOrganizerAction(
          'UPDATE_ANNOUNCEMENT',
          'announcement',
          `Updated announcement "${annTitle.trim()}"`,
          { targetId: annEditingId, tournamentId: annTourId, actorName: profile?.fullName },
        );
        setNotice('Announcement updated.');
      } else {
        const aId = makeSafeId('ann');
        await setDoc(doc(db, 'announcements', aId), {
          title: annTitle.trim().slice(0, 140),
          body: annBody.trim().slice(0, 2000),
          category: annCategory,
          tournamentId: annTourId,
          published: true,
          createdBy: user.uid,
          createdAt: now,
          updatedAt: now,
        });
        await logOrganizerAction(
          'POST_ANNOUNCEMENT',
          'announcement',
          `Posted announcement "${annTitle.trim()}"`,
          { targetId: aId, tournamentId: annTourId, actorName: profile?.fullName },
        );
        setNotice('Announcement published.');
      }
      setAnnEditingId(null);
      setAnnTitle('');
      setAnnBody('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save announcement.');
    } finally {
      setSavingAnn(false);
    }
  };

  const handleDeleteAnnouncement = async () => {
    if (!deleteAnnTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await deleteDoc(doc(db, 'announcements', deleteAnnTarget.id));
      await logOrganizerAction(
        'DELETE_ANNOUNCEMENT',
        'announcement',
        `Deleted announcement "${deleteAnnTarget.title}"`,
        { targetId: deleteAnnTarget.id, tournamentId: deleteAnnTarget.tournamentId, actorName: profile?.fullName },
      );
      setNotice('Announcement deleted.');
      setDeleteAnnTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete announcement.');
    } finally {
      setBusy(false);
    }
  };

  const titles: Record<Section, string> = {
    tournaments: 'My Approved Tournaments',
    proposals: 'Tournament Proposals',
    matches: 'Match Schedules',
    announcements: 'Tournament Announcements',
  };

  return (
    <OrganizerLayout title={titles[section]}>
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

        {/* MY APPROVED TOURNAMENTS */}
        {section === 'tournaments' && (
          <div className="space-y-6">
            {editingTour && (
              <form onSubmit={(e) => void handleSaveTournamentEdit(e)} className="bg-[#111114] border border-[#F5B82E]/35 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">
                    Edit Details: {editingTour.name}
                  </h3>
                  <button type="button" onClick={() => setEditingTour(null)} className="p-1 text-[#A1A1AA] hover:text-white">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament Name</label>
                    <input required value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Game Mode</label>
                    <select value={editMode} onChange={(e) => setEditMode(e.target.value as 'Squad' | 'Duo' | 'Solo' | 'Clash Squad')} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
                      <option value="Squad">Squad</option>
                      <option value="Duo">Duo</option>
                      <option value="Solo">Solo</option>
                      <option value="Clash Squad">Clash Squad</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Entry Fee (INR)</label>
                    <input type="number" min={0} value={editEntryFee} onChange={(e) => setEditEntryFee(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Prize Pool (INR)</label>
                    <input type="number" min={0} value={editPrizePool} onChange={(e) => setEditPrizePool(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Min Teams</label>
                    <input type="number" min={2} max={100} value={editMinTeams} onChange={(e) => setEditMinTeams(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Max Teams</label>
                    <input type="number" min={2} max={100} value={editMaxTeams} onChange={(e) => setEditMaxTeams(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Matches</label>
                    <input type="number" min={1} max={50} value={editMatchesCount} onChange={(e) => setEditMatchesCount(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Reg Opens</label>
                    <input type="date" value={editRegOpen} onChange={(e) => setEditRegOpen(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Reg Closes</label>
                    <input type="date" value={editRegClose} onChange={(e) => setEditRegClose(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament Date</label>
                    <input type="date" required value={editDate} onChange={(e) => setEditDate(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Match Time</label>
                    <input value={editTime} onChange={(e) => setEditTime(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-2">Maps</label>
                  <div className="flex flex-wrap gap-2">
                    {ALL_MAPS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setEditMaps((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]))}
                        className={`px-3 py-1.5 text-xs rounded-lg border ${
                          editMaps.includes(m)
                            ? 'bg-[#F5B82E]/15 border-[#F5B82E] text-[#F5B82E]'
                            : 'bg-[#08080A] border-[#27272F] text-[#A1A1AA]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Description</label>
                    <textarea rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Rules</label>
                    <textarea rows={3} value={editRules} onChange={(e) => setEditRules(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">Contact Details</label>
                  <input value={editContact} onChange={(e) => setEditContact(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                </div>
                <div className="flex justify-end gap-2.5">
                  <button type="button" onClick={() => setEditingTour(null)} className="px-4 py-2 border border-[#27272F] rounded-lg text-xs">Cancel</button>
                  <button type="submit" disabled={savingTour} className="px-5 py-2 bg-[#F5B82E] text-[#08080A] font-semibold text-xs rounded-lg disabled:opacity-50">
                    {savingTour ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            )}

            {qrTour && (
              <form onSubmit={(e) => void handleSaveQr(e)} className="bg-[#111114] border border-[#F5B82E]/35 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-2xl font-bold text-[#F5F5F7] flex items-center gap-2">
                    <QrCode className="w-5 h-5 text-[#F5B82E]" /> UPI QR Code: {qrTour.name}
                  </h3>
                  <button type="button" onClick={() => setQrTour(null)} className="p-1 text-[#A1A1AA] hover:text-white"><X className="w-5 h-5" /></button>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  <div className="lg:col-span-2 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-[#A1A1AA] mb-1">QR Title</label>
                        <input required value={qrTitle} onChange={(e) => setQrTitle(e.target.value)} className="w-full px-3.5 py-2 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs text-[#A1A1AA] mb-1">UPI ID</label>
                        <input value={qrUpiId} onChange={(e) => setQrUpiId(e.target.value)} placeholder="name@upi" className="w-full px-3.5 py-2 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-[#A1A1AA] mb-1">Instructions</label>
                      <textarea rows={2} value={qrInstructions} onChange={(e) => setQrInstructions(e.target.value)} className="w-full px-3.5 py-2 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                    </div>
                    <div className="flex flex-wrap items-center gap-4">
                      <input ref={qrInputRef} type="file" accept="image/png,image/jpeg,image/jpg,image/webp" onChange={(e) => void handleQrFile(e)} className="hidden" />
                      <button type="button" onClick={() => qrInputRef.current?.click()} className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#17171C] border border-[#27272F] rounded-lg text-xs font-semibold hover:border-[#F5B82E]">
                        <Upload className="w-3.5 h-3.5 text-[#F5B82E]" /> {qrImageDataUrl ? 'Replace QR Image' : 'Upload QR Image'}
                      </button>
                      <label className="inline-flex items-center gap-2 text-xs text-[#D4D4D8]">
                        <input type="checkbox" checked={qrEnabled} onChange={(e) => setQrEnabled(e.target.checked)} className="accent-[#F5B82E]" />
                        QR Payment Enabled
                      </label>
                    </div>
                  </div>
                  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#27272F] bg-[#08080A] p-4 min-h-[160px]">
                    {qrImageDataUrl ? (
                      <div className="bg-white p-2 rounded-lg"><img src={qrImageDataUrl} alt="QR" className="w-32 h-32 object-contain" /></div>
                    ) : (
                      <div className="text-xs text-[#71717A] text-center">No QR uploaded yet</div>
                    )}
                  </div>
                </div>
                <div className="flex justify-end gap-2.5">
                  <button type="button" onClick={() => setQrTour(null)} className="px-4 py-2 border border-[#27272F] rounded-lg text-xs">Cancel</button>
                  <button type="submit" disabled={savingQr} className="px-5 py-2 bg-[#F5B82E] text-[#08080A] font-semibold text-xs rounded-lg disabled:opacity-50">
                    {savingQr ? 'Saving...' : 'Save QR Code'}
                  </button>
                </div>
              </form>
            )}

            {viewRegsTour && (
              <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-2xl font-bold text-[#F5F5F7] flex items-center gap-2">
                      <Users className="w-5 h-5 text-[#F5B82E]" /> Registrations: {viewRegsTour.name}
                    </h3>
                    <p className="text-xs text-[#71717A]">Read-only team list. Payment verification is strictly Super Admin only.</p>
                  </div>
                  <button type="button" onClick={() => setViewRegsTour(null)} className="p-1 text-[#A1A1AA] hover:text-white"><X className="w-5 h-5" /></button>
                </div>
                {loadingRegs ? (
                  <div className="py-8 text-center text-sm text-[#71717A]">Loading registrations...</div>
                ) : registrations.length === 0 ? (
                  <div className="py-8 text-center text-sm text-[#71717A]">No teams registered for this tournament yet.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[#27272F] text-[#A1A1AA]">
                          <th className="py-2.5 px-3 text-left">Code</th>
                          <th className="py-2.5 px-3 text-left">Team</th>
                          <th className="py-2.5 px-3 text-left">Captain</th>
                          <th className="py-2.5 px-3 text-left">Payment Status</th>
                          <th className="py-2.5 px-3 text-left">Approval Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {registrations.map((r) => (
                          <tr key={r.id} className="border-b border-[#1E1E25] last:border-b-0">
                            <td className="py-2.5 px-3 font-mono text-[#A1A1AA]">{r.registrationCode}</td>
                            <td className="py-2.5 px-3 font-semibold text-[#F5F5F7]">{r.teamName}</td>
                            <td className="py-2.5 px-3 text-[#D4D4D8]">{r.captainName || '—'}</td>
                            <td className="py-2.5 px-3 text-[#F5B82E]">{r.paymentStatus}</td>
                            <td className="py-2.5 px-3 text-[#4ADE80]">{r.approvalStatus}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                    <th className="py-3 px-4 text-left">Tournament</th>
                    <th className="py-3 px-3 text-left">Date</th>
                    <th className="py-3 px-3 text-right">Fee / Prize</th>
                    <th className="py-3 px-3 text-right">Teams</th>
                    <th className="py-3 px-3 text-left">QR</th>
                    <th className="py-3 px-3 text-left">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {tournaments.length === 0 ? (
                    <tr><td colSpan={7} className="py-10 text-center text-[#71717A]">No approved tournaments assigned to you yet.</td></tr>
                  ) : (
                    tournaments.map((t) => (
                      <tr key={t.id} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#F5F5F7]">{t.name}</div>
                          <div className="text-[11px] text-[#71717A]">{t.gameMode} · {t.maps?.join(', ')}</div>
                        </td>
                        <td className="py-3 px-3 text-xs text-[#A1A1AA]">{formatDate(t.tournamentDate)} {t.matchTime || ''}</td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">
                          <div>{formatINR(t.entryFee)}</div>
                          <div className="text-[#F5B82E]">{formatINR(t.prizePool)}</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">{t.registeredCount || 0}/{t.maxTeams}</td>
                        <td className="py-3 px-3 text-xs">
                          {t.qrEnabled ? <span className="text-[#4ADE80]">Active</span> : <span className="text-[#71717A]">Not set</span>}
                        </td>
                        <td className="py-3 px-3 text-xs text-[#F5B82E]">{t.status}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                          <button type="button" onClick={() => void openRegistrations(t)} title="View registrations" className="p-1.5 text-[#A1A1AA] hover:text-[#4ADE80]">
                            <Eye className="w-4 h-4" />
                          </button>
                          <button type="button" onClick={() => void openQrEditor(t)} title="Manage UPI QR" className="p-1.5 text-[#A1A1AA] hover:text-[#F5B82E]">
                            <QrCode className="w-4 h-4" />
                          </button>
                          <button type="button" onClick={() => openEditTournament(t)} title="Edit details" className="p-1.5 text-[#A1A1AA] hover:text-[#F5B82E]">
                            <Pencil className="w-4 h-4" />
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

        {/* PENDING PROPOSALS */}
        {section === 'proposals' && (
          <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                  <th className="py-3 px-4 text-left">Proposal</th>
                  <th className="py-3 px-3 text-left">Mode / Maps</th>
                  <th className="py-3 px-3 text-left">Date</th>
                  <th className="py-3 px-3 text-right">Fee / Prize</th>
                  <th className="py-3 px-3 text-left">Approval Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {proposals.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-[#71717A]">You have not submitted any tournament proposals yet.</td></tr>
                ) : (
                  proposals.map((p) => (
                    <tr key={p.id} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#F5F5F7]">{p.name}</div>
                        <div className="text-[11px] text-[#71717A]">Submitted {formatDate(p.createdAt)}</div>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#D4D4D8]">{p.gameMode} · {p.maps?.join(', ')}</td>
                      <td className="py-3 px-3 text-xs text-[#A1A1AA]">{formatDate(p.tournamentDate)} {p.matchTime || ''}</td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">
                        <div>{formatINR(p.entryFee)}</div>
                        <div className="text-[#F5B82E]">{formatINR(p.prizePool)}</div>
                      </td>
                      <td className="py-3 px-3 text-xs">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${
                            p.approvalStatus === 'Approved'
                              ? 'bg-[#16A34A]/15 text-[#4ADE80] border-[#16A34A]/30'
                              : p.approvalStatus === 'Rejected'
                                ? 'bg-[#DC2626]/15 text-[#FCA5A5] border-[#DC2626]/30'
                                : 'bg-[#F5B82E]/15 text-[#FDE68A] border-[#F5B82E]/30'
                          }`}
                        >
                          {p.approvalStatus}
                        </span>
                        {p.rejectionReason && (
                          <div className="text-[10px] text-[#FCA5A5] mt-1 max-w-[200px]">{p.rejectionReason}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {p.approvalStatus === 'Pending Admin Approval' ? (
                          <button
                            type="button"
                            onClick={() => setWithdrawTarget(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#DC2626]/40 text-[#EF4444] rounded-lg hover:bg-[#DC2626]/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Withdraw
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#71717A]">Reviewed</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* MATCH SCHEDULES */}
        {section === 'matches' && (
          <div className="space-y-6">
            <div className="p-3.5 rounded-xl bg-[#111114] border border-[#27272F] text-xs text-[#A1A1AA]">
              Configure match numbers, maps, dates, and times for your approved tournaments. Room ID/Password publishing and official result entry are strictly controlled by Super Admin.
            </div>

            {tournaments.length === 0 ? (
              <div className="bg-[#111114] border border-[#27272F] rounded-xl p-10 text-center text-sm text-[#71717A]">
                You need at least one approved tournament before scheduling matches.
              </div>
            ) : (
              <>
                <form onSubmit={(e) => void handleSaveMatch(e)} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
                  <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">
                    {matchEditingId ? 'Update Match Schedule' : 'Add Match to Schedule'}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                    <div className="md:col-span-2">
                      <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament</label>
                      <select
                        required
                        disabled={Boolean(matchEditingId)}
                        value={matchTourId}
                        onChange={(e) => setMatchTourId(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm disabled:opacity-60"
                      >
                        {tournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[#A1A1AA] mb-1.5">Match #</label>
                      <input type="number" min={1} max={200} required value={matchNumber} onChange={(e) => setMatchNumber(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A1A1AA] mb-1.5">Map</label>
                      <select value={matchMap} onChange={(e) => setMatchMap(e.target.value as FreeFireMap)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
                        {ALL_MAPS.map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[#A1A1AA] mb-1.5">Date</label>
                      <input type="date" required value={matchDate} onChange={(e) => setMatchDate(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div className="w-full sm:w-56">
                      <label className="block text-xs text-[#A1A1AA] mb-1.5">Match Time (IST)</label>
                      <input value={matchTime} onChange={(e) => setMatchTime(e.target.value)} placeholder="19:30 IST" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                    </div>
                    <div className="flex gap-2">
                      {matchEditingId && (
                        <button type="button" onClick={() => setMatchEditingId(null)} className="px-4 py-2.5 border border-[#27272F] rounded-lg text-xs">Cancel</button>
                      )}
                      <button type="submit" disabled={savingMatch} className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-xs rounded-lg disabled:opacity-50">
                        <Plus className="w-4 h-4" /> {savingMatch ? 'Saving...' : matchEditingId ? 'Update Schedule' : 'Schedule Match'}
                      </button>
                    </div>
                  </div>
                </form>

                <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                        <th className="py-3 px-4 text-left">Tournament</th>
                        <th className="py-3 px-3 text-left">Match</th>
                        <th className="py-3 px-3 text-left">Map</th>
                        <th className="py-3 px-3 text-left">Schedule</th>
                        <th className="py-3 px-3 text-left">Status</th>
                        <th className="py-3 px-4 text-right">Edit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matches.length === 0 ? (
                        <tr><td colSpan={6} className="py-10 text-center text-[#71717A]">No matches scheduled yet.</td></tr>
                      ) : (
                        matches.map((m) => (
                          <tr key={m.id} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                            <td className="py-3 px-4 font-medium text-[#F5F5F7]">{m.tournamentName}</td>
                            <td className="py-3 px-3 font-mono text-xs text-[#F5B82E]">Match {m.matchNumber}</td>
                            <td className="py-3 px-3 text-xs text-[#D4D4D8]">{m.map}</td>
                            <td className="py-3 px-3 text-xs text-[#A1A1AA]">{formatDate(m.matchDate)} {m.matchTime || ''}</td>
                            <td className="py-3 px-3 text-xs text-[#A1A1AA]">{m.status}</td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setMatchEditingId(m.id);
                                  setMatchTourId(m.tournamentId);
                                  setMatchNumber(m.matchNumber);
                                  setMatchMap(m.map);
                                  setMatchDate(m.matchDate.slice(0, 10));
                                  setMatchTime(m.matchTime || '');
                                }}
                                className="p-1.5 text-[#A1A1AA] hover:text-[#F5B82E]"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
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
        )}

        {/* ANNOUNCEMENTS */}
        {section === 'announcements' && (
          <div className="space-y-6">
            {tournaments.length === 0 ? (
              <div className="bg-[#111114] border border-[#27272F] rounded-xl p-10 text-center text-sm text-[#71717A]">
                Announcements are scoped to your approved tournaments. Submit a proposal and wait for Super Admin approval first.
              </div>
            ) : (
              <>
                <form onSubmit={(e) => void handleSaveAnnouncement(e)} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
                  <h3 className="font-display text-2xl font-bold text-[#F5F5F7] flex items-center gap-2">
                    <Megaphone className="w-5 h-5 text-[#F5B82E]" />
                    {annEditingId ? 'Edit Announcement' : 'Publish Tournament Announcement'}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament</label>
                      <select
                        required
                        disabled={Boolean(annEditingId)}
                        value={annTourId}
                        onChange={(e) => setAnnTourId(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm disabled:opacity-60"
                      >
                        {tournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[#A1A1AA] mb-1.5">Category</label>
                      <select value={annCategory} onChange={(e) => setAnnCategory(e.target.value as Announcement['category'])} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
                        {ANN_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Headline</label>
                    <input required minLength={2} maxLength={140} value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="Check-in opens 30 minutes before Match 1" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Message</label>
                    <textarea required minLength={2} maxLength={2000} rows={3} value={annBody} onChange={(e) => setAnnBody(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                  </div>
                  <div className="flex justify-end gap-2">
                    {annEditingId && (
                      <button type="button" onClick={() => { setAnnEditingId(null); setAnnTitle(''); setAnnBody(''); }} className="px-4 py-2 border border-[#27272F] rounded-lg text-xs">Cancel</button>
                    )}
                    <button type="submit" disabled={savingAnn} className="px-5 py-2 bg-[#F5B82E] text-[#08080A] font-semibold text-xs rounded-lg disabled:opacity-50">
                      {savingAnn ? 'Saving...' : annEditingId ? 'Update Announcement' : 'Publish Announcement'}
                    </button>
                  </div>
                </form>

                <div className="space-y-3">
                  {announcements.length === 0 ? (
                    <div className="bg-[#111114] border border-[#27272F] rounded-xl p-8 text-center text-sm text-[#71717A]">
                      No announcements published yet.
                    </div>
                  ) : (
                    announcements.map((a) => {
                      const tour = tournaments.find((t) => t.id === a.tournamentId);
                      return (
                        <div key={a.id} className="bg-[#111114] border border-[#27272F] rounded-xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="text-[#F5B82E] font-semibold">{a.category}</span>
                              {tour && <span className="text-[#71717A]">· {tour.name}</span>}
                              <span className="text-[#71717A]">· {formatDate(a.createdAt)}</span>
                            </div>
                            <div className="font-semibold text-[#F5F5F7]">{a.title}</div>
                            <p className="text-xs text-[#A1A1AA] whitespace-pre-wrap">{a.body}</p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setAnnEditingId(a.id);
                                setAnnTourId(a.tournamentId || '');
                                setAnnTitle(a.title);
                                setAnnBody(a.body);
                                setAnnCategory(a.category);
                              }}
                              className="p-2 text-[#A1A1AA] hover:text-[#F5B82E]"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteAnnTarget(a)}
                              className="p-2 text-[#A1A1AA] hover:text-[#EF4444]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(withdrawTarget)}
        title="Withdraw Proposal"
        message={`Withdraw your pending proposal "${withdrawTarget?.name || ''}"? You can submit a new one anytime.`}
        confirmLabel="Withdraw Proposal"
        tone="danger"
        busy={busy}
        onCancel={() => setWithdrawTarget(null)}
        onConfirm={() => void handleWithdrawProposal()}
      />

      <ConfirmModal
        open={Boolean(deleteAnnTarget)}
        title="Delete Announcement"
        message={`Delete "${deleteAnnTarget?.title || ''}"?`}
        confirmLabel="Delete"
        tone="danger"
        busy={busy}
        onCancel={() => setDeleteAnnTarget(null)}
        onConfirm={() => void handleDeleteAnnouncement()}
      />
    </OrganizerLayout>
  );
}
