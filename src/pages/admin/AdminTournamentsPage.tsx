import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, setDoc } from 'firebase/firestore';
import { Pencil, Plus, QrCode, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../context/AuthContext';
import { logAdminAction } from '../../lib/adminAudit';
import { ASSETS } from '../../lib/assets';
import { OperationType, db, handleFirestoreError, makeSafeId } from '../../lib/firebase';
import { prepareUploadedImage } from '../../lib/media';
import { DEFAULT_SCORING_RULES, formatDate, formatINR } from '../../lib/scoring';
import type { FreeFireMap, Tournament, TournamentQrCode, TournamentStatus } from '../../lib/types';

const ALL_MAPS: FreeFireMap[] = ['Bermuda', 'Purgatory', 'Kalahari', 'Alpine', 'NeXTerra'];
const ALL_STATUSES: TournamentStatus[] = [
  'Upcoming',
  'Registration Open',
  'Registration Closed',
  'Live',
  'Completed',
  'Cancelled',
];

export function AdminTournamentsPage({ startCreating = false }: { startCreating?: boolean }) {
  const { user } = useAuth();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [showForm, setShowForm] = useState(startCreating);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  // Form fields
  const [name, setName] = useState('');
  const [bannerUrl, setBannerUrl] = useState(ASSETS.maps.Bermuda);
  const [description, setDescription] = useState('');
  const [gameMode, setGameMode] = useState<'Squad' | 'Duo' | 'Solo' | 'Clash Squad'>('Squad');
  const [maps, setMaps] = useState<FreeFireMap[]>(['Bermuda', 'Purgatory']);
  const [status, setStatus] = useState<TournamentStatus>('Registration Open');
  const [registrationOpenDate, setRegistrationOpenDate] = useState('');
  const [registrationCloseDate, setRegistrationCloseDate] = useState('');
  const [tournamentDate, setTournamentDate] = useState('');
  const [matchTime, setMatchTime] = useState('19:30 IST');
  const [entryFee, setEntryFee] = useState(100);
  const [prizePool, setPrizePool] = useState(5000);
  const [maxTeams, setMaxTeams] = useState(12);
  const [minTeams, setMinTeams] = useState(4);
  const [numberOfMatches, setNumberOfMatches] = useState(3);
  const [rules, setRules] = useState(
    '1. Only registered Free Fire UIDs may join.\n2. Emulators and hacks are strictly prohibited.\n3. Join custom lobby 10 minutes before match time.',
  );
  const [killPointsPerKill, setKillPointsPerKill] = useState(1);
  const [booyahBonus, setBooyahBonus] = useState(5);

  // Tournament-specific QR Code fields
  const qrInputRef = useRef<HTMLInputElement | null>(null);
  const [qrEnabled, setQrEnabled] = useState(false);
  const [qrTitle, setQrTitle] = useState('GH LEAGUES Official UPI');
  const [qrUpiId, setQrUpiId] = useState('');
  const [qrDescription, setQrDescription] = useState('');
  const [qrInstructions, setQrInstructions] = useState(
    'Scan the QR code with any UPI app, pay the exact entry fee, copy your 12-digit UTR number, and upload the payment screenshot.',
  );
  const [qrImageDataUrl, setQrImageDataUrl] = useState('');
  const [qrFileName, setQrFileName] = useState('');
  const [qrMimeType, setQrMimeType] = useState('image/png');
  const [qrError, setQrError] = useState('');
  const [qrRemoved, setQrRemoved] = useState(false);
  const [hadExistingQr, setHadExistingQr] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);

  const load = async () => {
    const snap = await getDocs(query(collection(db, 'tournaments'), limit(60)));
    setTournaments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament));
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (startCreating) setShowForm(true);
  }, [startCreating]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setBannerUrl(ASSETS.maps.Bermuda);
    setDescription('');
    setGameMode('Squad');
    setMaps(['Bermuda', 'Purgatory']);
    setStatus('Registration Open');
    setRegistrationOpenDate('');
    setRegistrationCloseDate('');
    setTournamentDate('');
    setMatchTime('19:30 IST');
    setEntryFee(100);
    setPrizePool(5000);
    setMaxTeams(12);
    setMinTeams(4);
    setNumberOfMatches(3);
    setKillPointsPerKill(1);
    setBooyahBonus(5);
    setQrEnabled(false);
    setQrTitle('GH LEAGUES Official UPI');
    setQrUpiId('');
    setQrDescription('');
    setQrInstructions(
      'Scan the QR code with any UPI app, pay the exact entry fee, copy your 12-digit UTR number, and upload the payment screenshot.',
    );
    setQrImageDataUrl('');
    setQrFileName('');
    setQrMimeType('image/png');
    setQrError('');
    setQrRemoved(false);
    setHadExistingQr(false);
  };

  const openEdit = async (t: Tournament) => {
    setEditingId(t.id);
    setName(t.name);
    setBannerUrl(t.bannerUrl || ASSETS.maps.Bermuda);
    setDescription(t.description || '');
    setGameMode(t.gameMode || 'Squad');
    setMaps(t.maps || ['Bermuda']);
    setStatus(t.status);
    setRegistrationOpenDate(t.registrationOpenDate || '');
    setRegistrationCloseDate(t.registrationCloseDate || '');
    setTournamentDate(t.tournamentDate ? t.tournamentDate.slice(0, 10) : '');
    setMatchTime(t.matchTime || '');
    setEntryFee(t.entryFee);
    setPrizePool(t.prizePool);
    setMaxTeams(t.maxTeams);
    setMinTeams(t.minTeams || 4);
    setNumberOfMatches(t.numberOfMatches || 3);
    setRules(t.rules || '');
    setKillPointsPerKill(t.scoringRules?.killPointsPerKill ?? 1);
    setBooyahBonus(t.scoringRules?.booyahBonus ?? 5);

    setQrEnabled(Boolean(t.qrEnabled));
    setQrTitle(t.qrTitle || `${t.name} Official UPI`);
    setQrUpiId(t.qrUpiId || '');
    setQrDescription('');
    setQrInstructions(
      'Scan the QR code with any UPI app, pay the exact entry fee, copy your 12-digit UTR number, and upload the payment screenshot.',
    );
    setQrImageDataUrl('');
    setQrFileName('');
    setQrMimeType('image/png');
    setQrError('');
    setQrRemoved(false);
    setHadExistingQr(false);
    setShowForm(true);

    try {
      const qrSnap = await getDoc(doc(db, 'tournamentQrCodes', t.id));
      if (qrSnap.exists()) {
        const qr = qrSnap.data() as TournamentQrCode;
        setQrEnabled(Boolean(qr.enabled));
        setQrTitle(qr.title || `${t.name} Official UPI`);
        setQrUpiId(qr.upiId || '');
        setQrDescription(qr.description || '');
        setQrInstructions(qr.instructions || '');
        setQrImageDataUrl(qr.imageDataUrl || '');
        setQrFileName(qr.fileName || '');
        setQrMimeType(qr.mimeType || 'image/png');
        setHadExistingQr(true);
      }
    } catch (err) {
      console.error('Failed to load tournament QR code:', err);
    }
  };

  const handleQrFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQrError('');
    setUploadingQr(true);
    try {
      const prepared = await prepareUploadedImage(file, { preserveCrispQr: true });
      setQrImageDataUrl(prepared.dataUrl);
      setQrFileName(prepared.fileName);
      setQrMimeType(prepared.mimeType);
      setQrRemoved(false);
      setQrEnabled(true);
    } catch (err) {
      setQrError(err instanceof Error ? err.message : 'Unable to process QR image.');
    } finally {
      setUploadingQr(false);
      if (qrInputRef.current) qrInputRef.current.value = '';
    }
  };

  const toggleMap = (m: FreeFireMap) => {
    setMaps((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setNotice('');
    const id = editingId || makeSafeId('tour');
    const existingTour = tournaments.find((t) => t.id === editingId);
    const now = new Date().toISOString();

    const effectiveQrEnabled = Boolean(qrEnabled && qrImageDataUrl && !qrRemoved);

    const payload = {
      name: name.trim().slice(0, 100),
      bannerUrl: bannerUrl.trim().slice(0, 500),
      description: description.trim().slice(0, 2000),
      gameMode,
      maps: maps.length ? maps : ['Bermuda'],
      status,
      registrationOpenDate: registrationOpenDate || now.slice(0, 10),
      registrationCloseDate: registrationCloseDate || tournamentDate || now.slice(0, 10),
      tournamentDate: tournamentDate || now.slice(0, 10),
      matchTime: matchTime.trim().slice(0, 40),
      entryFee: Math.max(0, Number(entryFee)),
      prizePool: Math.max(0, Number(prizePool)),
      prizeBreakdown: [
        { rank: 1, label: '1st Place', amount: Math.round(prizePool * 0.6) },
        { rank: 2, label: '2nd Place', amount: Math.round(prizePool * 0.3) },
        { rank: 3, label: '3rd Place', amount: Math.round(prizePool * 0.1) },
      ],
      maxTeams: Math.min(100, Math.max(2, Number(maxTeams))),
      minTeams: Math.max(2, Number(minTeams)),
      registeredCount: existingTour?.registeredCount || 0,
      numberOfMatches: Math.max(1, Number(numberOfMatches)),
      rules: rules.trim().slice(0, 4000),
      scoringRules: {
        placementPoints: existingTour?.scoringRules?.placementPoints || DEFAULT_SCORING_RULES.placementPoints,
        killPointsPerKill: Math.max(0, Number(killPointsPerKill)),
        booyahBonus: Math.max(0, Number(booyahBonus)),
        tieBreakers: DEFAULT_SCORING_RULES.tieBreakers,
      },
      qrEnabled: effectiveQrEnabled,
      qrTitle: effectiveQrEnabled ? (qrTitle.trim() || `${name.trim()} Official UPI`).slice(0, 120) : '',
      qrUpiId: effectiveQrEnabled ? qrUpiId.trim().slice(0, 120) : '',
      createdBy: existingTour?.createdBy || user.uid,
      createdAt: existingTour?.createdAt || now,
      updatedAt: now,
    };

    try {
      await setDoc(doc(db, 'tournaments', id), payload);

      if (qrImageDataUrl && !qrRemoved) {
        await setDoc(doc(db, 'tournamentQrCodes', id), {
          tournamentId: id,
          enabled: qrEnabled,
          title: (qrTitle.trim() || `${payload.name} Official UPI`).slice(0, 120),
          upiId: qrUpiId.trim().slice(0, 120),
          description: qrDescription.trim().slice(0, 400),
          instructions: qrInstructions.trim().slice(0, 1000),
          imageDataUrl: qrImageDataUrl,
          fileName: (qrFileName || 'tournament-qr.png').slice(0, 100),
          mimeType: qrMimeType || 'image/png',
          updatedBy: user.uid,
          updatedAt: now,
        });
      } else if (hadExistingQr && qrRemoved) {
        await deleteDoc(doc(db, 'tournamentQrCodes', id));
      }

      await logAdminAction(
        editingId ? 'UPDATE_TOURNAMENT' : 'CREATE_TOURNAMENT',
        'tournament',
        `${editingId ? 'Updated' : 'Created'} tournament "${payload.name}"${effectiveQrEnabled ? ' (UPI QR enabled)' : ''}`,
        id,
      );
      setNotice(`Tournament "${payload.name}" saved.`);
      setShowForm(false);
      resetForm();
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `tournaments/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (t: Tournament) => {
    if (!window.confirm(`Delete tournament "${t.name}"?`)) return;
    try {
      await deleteDoc(doc(db, 'tournaments', t.id));
      try {
        await deleteDoc(doc(db, 'tournamentQrCodes', t.id));
      } catch {
        // QR code document may not exist
      }
      await logAdminAction('DELETE_TOURNAMENT', 'tournament', `Deleted tournament "${t.name}"`, t.id);
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `tournaments/${t.id}`);
    }
  };

  return (
    <AdminLayout title={showForm ? (editingId ? 'Edit Tournament' : 'Create Tournament') : 'Manage Tournaments'}>
      <div className="space-y-6">
        {notice && (
          <div className="p-3 rounded-lg bg-[#F5B82E]/15 border border-[#F5B82E]/30 text-sm text-[#FDE68A]">
            {notice}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              if (showForm) {
                setShowForm(false);
                resetForm();
              } else {
                resetForm();
                setShowForm(true);
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B]"
          >
            <Plus className="w-4 h-4" /> {showForm ? 'Back to list' : 'Create Tournament'}
          </button>
        </div>

        {showForm ? (
          <form onSubmit={handleSave} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament Name</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="GH Leagues Championship" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Status</label>
                <select value={status} onChange={(e) => setStatus(e.target.value as TournamentStatus)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
                  {ALL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Entry Fee (INR)</label>
                <input type="number" min={0} value={entryFee} onChange={(e) => setEntryFee(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Prize Pool (INR)</label>
                <input type="number" min={0} value={prizePool} onChange={(e) => setPrizePool(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Game Mode</label>
                <select value={gameMode} onChange={(e) => setGameMode(e.target.value as 'Squad' | 'Duo' | 'Solo' | 'Clash Squad')} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
                  <option value="Squad">Squad</option>
                  <option value="Duo">Duo</option>
                  <option value="Solo">Solo</option>
                  <option value="Clash Squad">Clash Squad</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament Date</label>
                <input type="date" required value={tournamentDate} onChange={(e) => setTournamentDate(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Match Time</label>
                <input value={matchTime} onChange={(e) => setMatchTime(e.target.value)} placeholder="19:30 IST" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Max Teams</label>
                <input type="number" min={2} max={100} value={maxTeams} onChange={(e) => setMaxTeams(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Matches</label>
                <input type="number" min={1} max={50} value={numberOfMatches} onChange={(e) => setNumberOfMatches(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-2">Maps</label>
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

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Banner Image</label>
                <select value={bannerUrl} onChange={(e) => setBannerUrl(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
                  <option value={ASSETS.maps.Bermuda}>Bermuda Banner</option>
                  <option value={ASSETS.maps.Purgatory}>Purgatory Banner</option>
                  <option value={ASSETS.maps.Kalahari}>Kalahari Banner</option>
                  <option value={ASSETS.maps.NeXTerra}>NeXTerra Banner</option>
                  <option value={ASSETS.heroArena}>Championship Stage</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Kill Points per Kill</label>
                <input type="number" min={0} max={20} value={killPointsPerKill} onChange={(e) => setKillPointsPerKill(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Booyah Bonus Points</label>
                <input type="number" min={0} max={50} value={booyahBonus} onChange={(e) => setBooyahBonus(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Description</label>
              <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament Rules</label>
              <textarea rows={4} value={rules} onChange={(e) => setRules(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>

            {/* Dedicated Tournament-Specific UPI QR Code Upload Section */}
            <div className="pt-5 border-t border-[#27272F] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <QrCode className="w-5 h-5 text-[#F5B82E]" />
                  <div>
                    <h3 className="font-display text-xl font-bold text-[#F5F5F7] tracking-wide">
                      TOURNAMENT PAYMENT QR CODE
                    </h3>
                    <p className="text-xs text-[#71717A]">
                      Unique UPI QR code displayed exclusively for this tournament. Never shared with other tournaments.
                    </p>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2.5 text-sm text-[#D4D4D8] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={qrEnabled}
                    onChange={(e) => setQrEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#F5B82E] rounded"
                  />
                  <span>{qrEnabled ? 'QR Payment Enabled' : 'QR Payment Disabled'}</span>
                </label>
              </div>

              {qrError && (
                <div className="p-3 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/30 text-xs text-[#FCA5A5]">
                  {qrError}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 bg-[#0C0C0F] border border-[#27272F] rounded-xl p-5">
                <div className="lg:col-span-2 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-[#A1A1AA] mb-1.5">QR Title</label>
                      <input
                        value={qrTitle}
                        onChange={(e) => setQrTitle(e.target.value)}
                        placeholder="GH LEAGUES Official UPI"
                        className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A1A1AA] mb-1.5">UPI ID (Optional)</label>
                      <input
                        value={qrUpiId}
                        onChange={(e) => setQrUpiId(e.target.value)}
                        placeholder="ghleagues@upi"
                        className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Description</label>
                    <input
                      value={qrDescription}
                      onChange={(e) => setQrDescription(e.target.value)}
                      placeholder="Pay entry fee directly via PhonePe, Google Pay, or Paytm."
                      className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[#A1A1AA] mb-1.5">Payment Instructions</label>
                    <textarea
                      rows={3}
                      value={qrInstructions}
                      onChange={(e) => setQrInstructions(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      ref={qrInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/webp"
                      onChange={handleQrFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => qrInputRef.current?.click()}
                      disabled={uploadingQr}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] rounded-lg text-xs font-semibold text-[#F5F5F7] transition-colors disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#F5B82E]" />
                      {uploadingQr ? 'Processing...' : qrImageDataUrl && !qrRemoved ? 'Replace QR Code' : 'Upload QR Code'}
                    </button>
                    {qrImageDataUrl && !qrRemoved && (
                      <button
                        type="button"
                        onClick={() => {
                          setQrImageDataUrl('');
                          setQrFileName('');
                          setQrEnabled(false);
                          setQrRemoved(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#EF4444] border border-[#DC2626]/30 rounded-lg hover:bg-[#DC2626]/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove QR
                      </button>
                    )}
                    <span className="text-[11px] text-[#71717A]">
                      PNG, JPG, JPEG, or WEBP · Max 5 MB
                    </span>
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#27272F] bg-[#08080A] p-4 min-h-[210px]">
                  {qrImageDataUrl && !qrRemoved ? (
                    <div className="space-y-2 text-center">
                      <div className="bg-white p-2.5 rounded-lg inline-block">
                        <img
                          src={qrImageDataUrl}
                          alt="Tournament UPI QR Preview"
                          className="w-40 h-40 object-contain"
                        />
                      </div>
                      <div className="text-[11px] text-[#A1A1AA] truncate max-w-[180px] mx-auto">
                        {qrFileName || 'QR image ready'}
                      </div>
                      <div className="text-[11px] text-[#F5B82E]">
                        {qrEnabled ? 'Active on save' : 'Saved as disabled'}
                      </div>
                    </div>
                  ) : (
                    <div className="text-center space-y-1.5 text-[#71717A]">
                      <QrCode className="w-10 h-10 mx-auto opacity-35" />
                      <p className="text-xs">No QR code uploaded</p>
                      <p className="text-[11px]">Upload to offer Scan &amp; Pay</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => { setShowForm(false); resetForm(); }} className="px-4 py-2.5 border border-[#27272F] rounded-lg text-sm">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-6 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] disabled:opacity-50">
                {saving ? 'Saving...' : editingId ? 'Update Tournament' : 'Publish Tournament'}
              </button>
            </div>
          </form>
        ) : (
          <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                  <th className="py-3 px-4 text-left">Tournament</th>
                  <th className="py-3 px-4 text-left">Status</th>
                  <th className="py-3 px-3 text-left">QR Payment</th>
                  <th className="py-3 px-3 text-right">Entry Fee</th>
                  <th className="py-3 px-3 text-right">Prize Pool</th>
                  <th className="py-3 px-3 text-right">Slots</th>
                  <th className="py-3 px-4 text-left">Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {tournaments.length === 0 ? (
                  <tr><td colSpan={8} className="py-10 text-center text-[#71717A]">No tournaments created yet.</td></tr>
                ) : (
                  tournaments.map((t) => (
                    <tr key={t.id} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                      <td className="py-3 px-4 font-semibold text-[#F5F5F7]">{t.name}</td>
                      <td className="py-3 px-4 text-xs text-[#F5B82E]">{t.status}</td>
                      <td className="py-3 px-3 text-xs">
                        {t.qrEnabled ? (
                          <span className="text-[#4ADE80] font-medium inline-flex items-center gap-1">
                            <QrCode className="w-3.5 h-3.5" /> Enabled
                          </span>
                        ) : (
                          <span className="text-[#71717A]">Off</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{formatINR(t.entryFee)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5B82E]">{formatINR(t.prizePool)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{t.registeredCount || 0}/{t.maxTeams}</td>
                      <td className="py-3 px-4 text-xs text-[#A1A1AA]">{formatDate(t.tournamentDate)}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button type="button" onClick={() => openEdit(t)} className="p-1.5 text-[#A1A1AA] hover:text-[#F5B82E]" aria-label="Edit tournament">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => handleDelete(t)} className="p-1.5 text-[#A1A1AA] hover:text-[#EF4444]" aria-label="Delete tournament">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
