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
  CheckCircle2,
  Clock,
  Eye,
  Megaphone,
  PlusSquare,
  ShieldAlert,
  Trash2,
  Trophy,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ConfirmModal } from '../../components/ConfirmModal';
import { PlayerLayout } from '../../components/PlayerLayout';
import { useAuth } from '../../context/AuthContext';
import { ASSETS } from '../../lib/assets';
import { db, makeSafeId } from '../../lib/firebase';
import { prepareUploadedImage } from '../../lib/media';
import { formatDate, formatINR } from '../../lib/scoring';
import type {
  Announcement,
  FreeFireMap,
  Tournament,
  TournamentProposal,
  TournamentRegistration,
} from '../../lib/types';

const ALL_MAPS: FreeFireMap[] = ['Bermuda', 'Purgatory', 'Kalahari', 'Alpine', 'NeXTerra'];
const GAME_MODES: Array<'Squad' | 'Duo' | 'Solo' | 'Clash Squad'> = [
  'Squad',
  'Duo',
  'Solo',
  'Clash Squad',
];

const BANNER_PRESETS = [
  { label: 'Bermuda Arena', value: ASSETS.maps.Bermuda },
  { label: 'Purgatory', value: ASSETS.maps.Purgatory },
  { label: 'Kalahari', value: ASSETS.maps.Kalahari },
  { label: 'NeXTerra', value: ASSETS.maps.NeXTerra },
  { label: 'Championship Stage', value: ASSETS.heroArena },
];

export function PlayerCreateTournamentPage() {
  const { user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<'create' | 'proposals' | 'organized'>('create');
  const [proposals, setProposals] = useState<TournamentProposal[]>([]);
  const [organized, setOrganized] = useState<Tournament[]>([]);
  const [selectedTourId, setSelectedTourId] = useState('');
  const [tourRegs, setTourRegs] = useState<TournamentRegistration[]>([]);
  const [tourAnns, setTourAnns] = useState<Announcement[]>([]);
  const [loadingTourData, setLoadingTourData] = useState(false);

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TournamentProposal | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Proposal form state
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState('');
  const [bannerUrl, setBannerUrl] = useState(ASSETS.maps.Bermuda);
  const [bannerFileName, setBannerFileName] = useState('');
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [description, setDescription] = useState('');
  const [gameMode, setGameMode] = useState<'Squad' | 'Duo' | 'Solo' | 'Clash Squad'>('Squad');
  const [maps, setMaps] = useState<FreeFireMap[]>(['Bermuda', 'Purgatory']);
  const [tournamentDate, setTournamentDate] = useState('');
  const [matchTime, setMatchTime] = useState('19:30 IST');
  const [registrationOpenDate, setRegistrationOpenDate] = useState('');
  const [registrationCloseDate, setRegistrationCloseDate] = useState('');
  const [entryFee, setEntryFee] = useState(100);
  const [prizePool, setPrizePool] = useState(2000);
  const [maxTeams, setMaxTeams] = useState(12);
  const [minTeams, setMinTeams] = useState(4);
  const [numberOfMatches, setNumberOfMatches] = useState(3);
  const [rules, setRules] = useState(
    '1. Only registered Free Fire UIDs are allowed.\n2. Emulators, scripts, and hacks result in instant disqualification.\n3. Join custom room lobby 10 minutes before match start.',
  );
  const [contactInfo, setContactInfo] = useState(profile?.phone || profile?.email || '');

  // Organizer announcement form
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [postingAnn, setPostingAnn] = useState(false);

  const loadMine = async () => {
    if (!user) return;
    setError('');
    try {
      const [pSnap, tSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'tournamentProposals'),
            where('organizerId', '==', user.uid),
            limit(50),
          ),
        ),
        getDocs(
          query(
            collection(db, 'tournaments'),
            where('organizerId', '==', user.uid),
            limit(30),
          ),
        ),
      ]);
      const pList = pSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as TournamentProposal)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      const tList = tSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as Tournament)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setProposals(pList);
      setOrganized(tList);
      if (!selectedTourId && tList.length > 0) {
        setSelectedTourId(tList[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your tournament proposals.');
    }
  };

  useEffect(() => {
    void loadMine();
  }, [user]);

  useEffect(() => {
    if (!selectedTourId) {
      setTourRegs([]);
      setTourAnns([]);
      return;
    }
    let cancelled = false;
    setLoadingTourData(true);
    Promise.all([
      getDocs(
        query(
          collection(db, 'tournamentRegistrations'),
          where('tournamentId', '==', selectedTourId),
          limit(100),
        ),
      ),
      getDocs(
        query(
          collection(db, 'announcements'),
          where('tournamentId', '==', selectedTourId),
          limit(40),
        ),
      ),
    ])
      .then(([rSnap, aSnap]) => {
        if (cancelled) return;
        setTourRegs(
          rSnap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as TournamentRegistration)
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
        );
        setTourAnns(
          aSnap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as Announcement)
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load tournament registrations.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingTourData(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedTourId]);

  const toggleMap = (m: FreeFireMap) => {
    setMaps((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  };

  const handleBannerUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploadingBanner(true);
    try {
      const prepared = await prepareUploadedImage(file);
      setBannerUrl(prepared.dataUrl);
      setBannerFileName(prepared.fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process banner image.');
    } finally {
      setUploadingBanner(false);
      if (bannerInputRef.current) bannerInputRef.current.value = '';
    }
  };

  const resetForm = () => {
    setName('');
    setBannerUrl(ASSETS.maps.Bermuda);
    setBannerFileName('');
    setDescription('');
    setGameMode('Squad');
    setMaps(['Bermuda', 'Purgatory']);
    setTournamentDate('');
    setMatchTime('19:30 IST');
    setRegistrationOpenDate('');
    setRegistrationCloseDate('');
    setEntryFee(100);
    setPrizePool(2000);
    setMaxTeams(12);
    setMinTeams(4);
    setNumberOfMatches(3);
    setContactInfo(profile?.phone || profile?.email || '');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || submitting) return;
    setNotice('');
    setError('');

    if (name.trim().length < 4) {
      setError('Tournament name must be at least 4 characters.');
      return;
    }
    if (!tournamentDate) {
      setError('Please select a tournament date.');
      return;
    }
    if (maxTeams < minTeams) {
      setError('Max teams must be greater than or equal to minimum teams.');
      return;
    }
    if (maps.length === 0) {
      setError('Select at least one Free Fire map.');
      return;
    }

    setSubmitting(true);
    const id = makeSafeId('prop');
    const now = new Date().toISOString();
    const organizerName = (profile?.fullName || profile?.username || user.email || 'Player').slice(0, 80);

    try {
      const payload: Omit<TournamentProposal, 'id'> = {
        name: name.trim().slice(0, 100),
        bannerUrl: bannerUrl.slice(0, 950000),
        description: description.trim().slice(0, 2000),
        gameMode,
        maps,
        tournamentDate,
        matchTime: matchTime.trim().slice(0, 40),
        registrationOpenDate: registrationOpenDate || now.slice(0, 10),
        registrationCloseDate: registrationCloseDate || tournamentDate,
        entryFee: Math.max(0, Number(entryFee)),
        prizePool: Math.max(0, Number(prizePool)),
        maxTeams: Math.min(100, Math.max(2, Number(maxTeams))),
        minTeams: Math.max(2, Number(minTeams)),
        numberOfMatches: Math.min(50, Math.max(1, Number(numberOfMatches))),
        rules: rules.trim().slice(0, 4000),
        contactInfo: contactInfo.trim().slice(0, 160),
        organizerId: user.uid,
        organizerName,
        organizerEmail: user.email || '',
        approvalStatus: 'Pending Admin Approval',
        createdAt: now,
        updatedAt: now,
      };

      await setDoc(doc(db, 'tournamentProposals', id), payload);

      // Alert admin inbox (best effort)
      try {
        await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
          recipientUid: 'admin',
          recipientRole: 'admin',
          title: 'New Player Tournament Proposal',
          message: `${organizerName} submitted "${payload.name}" (${payload.gameMode}, ${formatINR(payload.prizePool)} prize pool) for admin review.`,
          category: 'Proposal',
          read: false,
          createdAt: now,
        });
      } catch {
        // Admin alert should not block saved proposal
      }

      setNotice(
        `Proposal "${payload.name}" submitted with status Pending Admin Approval. It will go public only after an administrator reviews and approves it.`,
      );
      resetForm();
      await loadMine();
      setActiveTab('proposals');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit tournament proposal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteProposal = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    setNotice('');
    try {
      await deleteDoc(doc(db, 'tournamentProposals', deleteTarget.id));
      setNotice(`Deleted pending proposal "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await loadMine();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete proposal.');
    } finally {
      setDeleting(false);
    }
  };

  const handlePostAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !selectedTourId || postingAnn) return;
    setError('');
    setNotice('');
    setPostingAnn(true);
    const now = new Date().toISOString();
    const id = makeSafeId('ann');
    try {
      await setDoc(doc(db, 'announcements', id), {
        title: annTitle.trim().slice(0, 120),
        body: annBody.trim().slice(0, 2000),
        category: 'Tournament',
        tournamentId: selectedTourId,
        published: true,
        createdBy: user.uid,
        createdAt: now,
        updatedAt: now,
      });
      setAnnTitle('');
      setAnnBody('');
      setNotice('Tournament announcement posted.');
      const aSnap = await getDocs(
        query(collection(db, 'announcements'), where('tournamentId', '==', selectedTourId), limit(40)),
      );
      setTourAnns(
        aSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Announcement)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post tournament announcement.');
    } finally {
      setPostingAnn(false);
    }
  };

  const selectedTour = organized.find((t) => t.id === selectedTourId) || null;
  const regStats = useMemo(() => {
    const confirmed = tourRegs.filter(
      (r) =>
        r.approvalStatus === 'Approved' ||
        r.approvalStatus === 'Confirmed' ||
        r.approvalStatus === 'Registration Confirmed' ||
        r.paymentStatus === 'Approved' ||
        r.paymentStatus === 'Successful',
    ).length;
    const pending = tourRegs.filter(
      (r) =>
        r.approvalStatus === 'Pending' ||
        r.approvalStatus === 'Submitted' ||
        r.approvalStatus === 'Payment Pending Verification',
    ).length;
    const rejected = tourRegs.filter(
      (r) => r.approvalStatus === 'Rejected' || r.approvalStatus === 'Payment Rejected',
    ).length;
    return { total: tourRegs.length, confirmed, pending, rejected };
  }, [tourRegs]);

  const statusBadge = (status: TournamentProposal['approvalStatus']) => {
    if (status === 'Approved') {
      return 'bg-[#16A34A]/15 text-[#4ADE80] border-[#16A34A]/30';
    }
    if (status === 'Rejected') {
      return 'bg-[#DC2626]/15 text-[#FCA5A5] border-[#DC2626]/30';
    }
    return 'bg-[#F5B82E]/15 text-[#FDE68A] border-[#F5B82E]/30';
  };

  return (
    <PlayerLayout title="Create Tournament">
      <div className="space-y-6">
        <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs text-[#F5B82E] font-semibold uppercase tracking-wider">
              <ShieldAlert className="w-4 h-4" /> Admin Review Required
            </div>
            <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">
              HOST A FREE FIRE TOURNAMENT
            </h2>
            <p className="text-xs text-[#A1A1AA] max-w-2xl">
              Submit your tournament proposal for GH LEAGUES admin review. Proposals are never published
              automatically. Once approved, you can view participating teams, registration statuses, and post
              tournament announcements (payment approvals and official scores remain admin-only).
            </p>
          </div>
        </div>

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

        <div className="flex flex-wrap gap-2 border-b border-[#27272F] pb-3">
          {[
            { id: 'create', label: 'Submit Proposal', icon: PlusSquare },
            { id: 'proposals', label: `My Proposals (${proposals.length})`, icon: Clock },
            { id: 'organized', label: `My Organized Tournaments (${organized.length})`, icon: Trophy },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id as 'create' | 'proposals' | 'organized')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === id
                  ? 'bg-[#F5B82E] text-[#08080A]'
                  : 'bg-[#111114] border border-[#27272F] text-[#A1A1AA] hover:text-[#F5F5F7]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        {activeTab === 'create' && (
          <form onSubmit={handleSubmit} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Sunday Clash Squad Cup"
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Game Mode *</label>
                <select
                  value={gameMode}
                  onChange={(e) =>
                    setGameMode(e.target.value as 'Squad' | 'Duo' | 'Solo' | 'Clash Squad')
                  }
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
                >
                  {GAME_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Format, lobby rules, check-in notes, and prize distribution highlights..."
                className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament Date *</label>
                <input
                  type="date"
                  required
                  value={tournamentDate}
                  onChange={(e) => setTournamentDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Match Time (IST)</label>
                <input
                  value={matchTime}
                  onChange={(e) => setMatchTime(e.target.value)}
                  placeholder="19:30 IST"
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Registration Opens</label>
                <input
                  type="date"
                  value={registrationOpenDate}
                  onChange={(e) => setRegistrationOpenDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Registration Closes</label>
                <input
                  type="date"
                  value={registrationCloseDate}
                  onChange={(e) => setRegistrationCloseDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Entry Fee (INR)</label>
                <input
                  type="number"
                  min={0}
                  value={entryFee}
                  onChange={(e) => setEntryFee(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono text-[#F5F5F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Prize Pool (INR)</label>
                <input
                  type="number"
                  min={0}
                  value={prizePool}
                  onChange={(e) => setPrizePool(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono text-[#F5F5F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Min Teams</label>
                <input
                  type="number"
                  min={2}
                  max={100}
                  value={minTeams}
                  onChange={(e) => setMinTeams(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono text-[#F5F5F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Max Teams</label>
                <input
                  type="number"
                  min={2}
                  max={100}
                  value={maxTeams}
                  onChange={(e) => setMaxTeams(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono text-[#F5F5F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Matches</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={numberOfMatches}
                  onChange={(e) => setNumberOfMatches(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono text-[#F5F5F7]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-2">Maps *</label>
              <div className="flex flex-wrap gap-2">
                {ALL_MAPS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleMap(m)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      maps.includes(m)
                        ? 'bg-[#F5B82E]/15 border-[#F5B82E] text-[#F5B82E]'
                        : 'bg-[#08080A] border-[#27272F] text-[#A1A1AA]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
              <div className="lg:col-span-2 space-y-4">
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">Banner Preset or Upload</label>
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={BANNER_PRESETS.some((p) => p.value === bannerUrl) ? bannerUrl : ''}
                      onChange={(e) => {
                        if (e.target.value) {
                          setBannerUrl(e.target.value);
                          setBannerFileName('');
                        }
                      }}
                      className="flex-1 min-w-[200px] px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
                    >
                      <option value="">Custom uploaded banner</option>
                      {BANNER_PRESETS.map((b) => (
                        <option key={b.label} value={b.value}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                    <input
                      ref={bannerInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/webp"
                      onChange={handleBannerUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingBanner}
                      onClick={() => bannerInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] rounded-lg text-xs font-semibold text-[#F5F5F7] disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#F5B82E]" />
                      {uploadingBanner ? 'Uploading...' : 'Upload Banner'}
                    </button>
                  </div>
                  {bannerFileName && (
                    <div className="text-[11px] text-[#71717A] mt-1">Uploaded: {bannerFileName}</div>
                  )}
                </div>

                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">Organizer Contact Info</label>
                  <input
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    placeholder="Phone, WhatsApp, or Discord ID"
                    className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
                  />
                </div>
              </div>

              <div className="rounded-xl overflow-hidden border border-[#27272F] bg-[#08080A]">
                <img
                  src={bannerUrl}
                  alt="Tournament banner preview"
                  className="w-full h-36 object-cover"
                />
                <div className="px-3 py-2 text-[11px] text-[#A1A1AA]">Banner preview</div>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Rules</label>
              <textarea
                rows={4}
                value={rules}
                onChange={(e) => setRules(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#27272F]">
              <span className="text-xs text-[#71717A]">
                Status on submit: <strong className="text-[#FDE68A]">Pending Admin Approval</strong>
              </span>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 bg-[#F5B82E] hover:bg-[#E0A21B] text-[#08080A] font-semibold text-sm rounded-lg transition-colors disabled:opacity-50"
              >
                {submitting ? 'Submitting Proposal...' : 'Submit for Admin Approval'}
              </button>
            </div>
          </form>
        )}

        {activeTab === 'proposals' && (
          <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                  <th className="py-3 px-4 text-left">Tournament</th>
                  <th className="py-3 px-3 text-left">Mode</th>
                  <th className="py-3 px-3 text-left">Date</th>
                  <th className="py-3 px-3 text-right">Fee</th>
                  <th className="py-3 px-3 text-right">Prize Pool</th>
                  <th className="py-3 px-4 text-left">Approval Status</th>
                  <th className="py-3 px-4 text-left">Review Note</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {proposals.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-[#71717A]">
                      No tournament proposals submitted yet.
                    </td>
                  </tr>
                ) : (
                  proposals.map((p) => (
                    <tr key={p.id} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#F5F5F7]">{p.name}</div>
                        <div className="text-[11px] text-[#71717A]">
                          {p.maps?.join(', ')} · {p.numberOfMatches} matches
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#D4D4D8]">{p.gameMode}</td>
                      <td className="py-3 px-3 text-xs text-[#A1A1AA]">
                        {formatDate(p.tournamentDate)} {p.matchTime ? `· ${p.matchTime}` : ''}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{formatINR(p.entryFee)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5B82E]">
                        {formatINR(p.prizePool)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2.5 py-1 text-[11px] font-semibold rounded border whitespace-nowrap ${statusBadge(
                            p.approvalStatus,
                          )}`}
                        >
                          {p.approvalStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#A1A1AA] max-w-[220px]">
                        {p.rejectionReason
                          ? p.rejectionReason
                          : p.approvalStatus === 'Approved'
                            ? 'Published by admin'
                            : 'Awaiting admin review'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {p.approvalStatus === 'Pending Admin Approval' ? (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#DC2626]/40 text-[#EF4444] rounded hover:bg-[#DC2626]/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Withdraw
                          </button>
                        ) : p.approvalStatus === 'Approved' ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (p.publishedTournamentId) setSelectedTourId(p.publishedTournamentId);
                              setActiveTab('organized');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#F5B82E]/15 text-[#F5B82E] border border-[#F5B82E]/30 rounded"
                          >
                            <Eye className="w-3.5 h-3.5" /> Manage
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#71717A]">Closed</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'organized' && (
          <div className="space-y-6">
            {organized.length === 0 ? (
              <div className="bg-[#111114] border border-[#27272F] rounded-xl p-10 text-center space-y-2">
                <Trophy className="w-8 h-8 mx-auto text-[#71717A]" />
                <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">
                  No approved tournaments yet
                </h3>
                <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
                  Once an administrator approves your proposal, it appears here so you can monitor registered
                  teams and post tournament updates.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="text-xs text-[#A1A1AA]">Select Organized Tournament:</label>
                  <select
                    value={selectedTourId}
                    onChange={(e) => setSelectedTourId(e.target.value)}
                    className="px-3.5 py-2 bg-[#111114] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
                  >
                    {organized.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.status})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedTour && (
                  <>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
                        <div className="text-xs text-[#A1A1AA]">Total Registrations</div>
                        <div className="font-display text-3xl font-bold text-[#F5F5F7] mt-1 tabular-nums">
                          {regStats.total}
                        </div>
                        <div className="text-[11px] text-[#71717A]">Max {selectedTour.maxTeams} squads</div>
                      </div>
                      <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
                        <div className="text-xs text-[#A1A1AA]">Confirmed Teams</div>
                        <div className="font-display text-3xl font-bold text-[#4ADE80] mt-1 tabular-nums">
                          {regStats.confirmed}
                        </div>
                      </div>
                      <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
                        <div className="text-xs text-[#A1A1AA]">Pending Verification</div>
                        <div className="font-display text-3xl font-bold text-[#F5B82E] mt-1 tabular-nums">
                          {regStats.pending}
                        </div>
                      </div>
                      <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
                        <div className="text-xs text-[#A1A1AA]">Rejected</div>
                        <div className="font-display text-3xl font-bold text-[#EF4444] mt-1 tabular-nums">
                          {regStats.rejected}
                        </div>
                      </div>
                    </div>

                    <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
                      <div className="px-5 py-3.5 border-b border-[#27272F] bg-[#0C0C0F] flex items-center gap-2">
                        <Users className="w-4 h-4 text-[#F5B82E]" />
                        <h3 className="font-display text-xl font-bold text-[#F5F5F7]">
                          Registered Teams (Read-Only Payment Status)
                        </h3>
                      </div>
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-[#27272F] text-xs text-[#A1A1AA]">
                            <th className="py-3 px-4 text-left">Reg Code</th>
                            <th className="py-3 px-4 text-left">Team</th>
                            <th className="py-3 px-4 text-left">Captain</th>
                            <th className="py-3 px-3 text-right">Fee</th>
                            <th className="py-3 px-4 text-left">Payment Status</th>
                            <th className="py-3 px-4 text-left">Registration Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {loadingTourData ? (
                            <tr>
                              <td colSpan={6} className="py-8 text-center text-[#71717A]">
                                Loading registrations...
                              </td>
                            </tr>
                          ) : tourRegs.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-8 text-center text-[#71717A]">
                                No squads have registered for this tournament yet.
                              </td>
                            </tr>
                          ) : (
                            tourRegs.map((r) => (
                              <tr key={r.id} className="border-b border-[#1E1E25] last:border-b-0">
                                <td className="py-3 px-4 font-mono text-xs text-[#F5B82E]">
                                  {r.registrationCode}
                                </td>
                                <td className="py-3 px-4 font-semibold text-[#F5F5F7]">{r.teamName}</td>
                                <td className="py-3 px-4 text-[#A1A1AA]">{r.captainName || '—'}</td>
                                <td className="py-3 px-3 text-right font-mono">{formatINR(r.entryFee)}</td>
                                <td className="py-3 px-4 text-xs text-[#D4D4D8]">{r.paymentStatus}</td>
                                <td className="py-3 px-4 text-xs text-[#F5B82E]">{r.approvalStatus}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      <form
                        onSubmit={handlePostAnnouncement}
                        className="bg-[#111114] border border-[#27272F] rounded-xl p-5 space-y-4"
                      >
                        <div className="flex items-center gap-2">
                          <Megaphone className="w-4 h-4 text-[#F5B82E]" />
                          <h3 className="font-display text-xl font-bold text-[#F5F5F7]">
                            Post Tournament Announcement
                          </h3>
                        </div>
                        <input
                          required
                          value={annTitle}
                          onChange={(e) => setAnnTitle(e.target.value)}
                          placeholder="Lobby update, delay notice, check-in reminder..."
                          className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
                        />
                        <textarea
                          required
                          rows={3}
                          value={annBody}
                          onChange={(e) => setAnnBody(e.target.value)}
                          placeholder="Share an update with squads registered in this tournament..."
                          className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
                        />
                        <button
                          type="submit"
                          disabled={postingAnn}
                          className="px-5 py-2 bg-[#F5B82E] text-[#08080A] font-semibold text-xs rounded-lg disabled:opacity-50"
                        >
                          {postingAnn ? 'Posting...' : 'Post Announcement'}
                        </button>
                      </form>

                      <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5 space-y-3">
                        <h3 className="font-display text-xl font-bold text-[#F5F5F7]">
                          Recent Tournament Updates
                        </h3>
                        {tourAnns.length === 0 ? (
                          <p className="text-xs text-[#71717A] py-4">
                            No announcements posted for this tournament yet.
                          </p>
                        ) : (
                          <div className="divide-y divide-[#1E1E25]">
                            {tourAnns.map((a) => (
                              <div key={a.id} className="py-3">
                                <div className="text-xs text-[#F5B82E]">{formatDate(a.createdAt)}</div>
                                <div className="font-semibold text-sm text-[#F5F5F7]">{a.title}</div>
                                <p className="text-xs text-[#A1A1AA] mt-0.5">{a.body}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Withdraw Tournament Proposal"
        message={`Withdraw "${deleteTarget?.name || ''}"? Only pending proposals can be withdrawn.`}
        confirmLabel="Withdraw Proposal"
        tone="danger"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteProposal()}
      />
    </PlayerLayout>
  );
}
