import { doc, setDoc } from 'firebase/firestore';
import { AlertCircle, CheckCircle2, QrCode, Send, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { OrganizerLayout } from '../../components/OrganizerLayout';
import { useAuth } from '../../context/AuthContext';
import { ASSETS } from '../../lib/assets';
import { db, makeSafeId } from '../../lib/firebase';
import { prepareUploadedImage } from '../../lib/media';
import { logOrganizerAction } from '../../lib/organizerAudit';
import type { FreeFireMap } from '../../lib/types';

const ALL_MAPS: FreeFireMap[] = ['Bermuda', 'Purgatory', 'Kalahari', 'Alpine', 'NeXTerra'];
const PRESET_BANNERS = [
  { label: 'Bermuda Arena', url: ASSETS.maps.Bermuda },
  { label: 'Purgatory Ridge', url: ASSETS.maps.Purgatory },
  { label: 'Kalahari Desert', url: ASSETS.maps.Kalahari },
  { label: 'NeXTerra Cyber', url: ASSETS.maps.NeXTerra },
  { label: 'Championship Stage', url: ASSETS.heroArena },
];

export function OrganizerCreateTournamentPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const qrInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [bannerUrl, setBannerUrl] = useState(ASSETS.maps.Bermuda);
  const [bannerFileName, setBannerFileName] = useState('');
  const [gameMode, setGameMode] = useState<'Squad' | 'Duo' | 'Solo' | 'Clash Squad'>('Squad');
  const [maps, setMaps] = useState<FreeFireMap[]>(['Bermuda', 'Purgatory']);
  const [entryFee, setEntryFee] = useState(50);
  const [prizePool, setPrizePool] = useState(2500);
  const [minTeams, setMinTeams] = useState(4);
  const [maxTeams, setMaxTeams] = useState(12);
  const [numberOfMatches, setNumberOfMatches] = useState(3);
  const [registrationOpenDate, setRegistrationOpenDate] = useState('');
  const [registrationCloseDate, setRegistrationCloseDate] = useState('');
  const [tournamentDate, setTournamentDate] = useState('');
  const [matchTime, setMatchTime] = useState('19:30 IST');
  const [matchSchedule, setMatchSchedule] = useState(
    'Match 1 (Bermuda) - 19:30 IST\nMatch 2 (Purgatory) - 20:15 IST\nMatch 3 (Kalahari) - 21:00 IST',
  );
  const [rules, setRules] = useState(
    '1. Registered Free Fire UIDs only.\n2. Emulators, scripts, and teaming are strictly prohibited.\n3. Join lobby 10 minutes before scheduled match time.',
  );
  const [contactInfo, setContactInfo] = useState(profile?.phone || profile?.email || '');

  // Optional UPI QR submission
  const [qrTitle, setQrTitle] = useState('');
  const [qrUpiId, setQrUpiId] = useState('');
  const [qrInstructions, setQrInstructions] = useState(
    'Scan and pay the exact entry fee via any UPI app. Submit your 12-digit UTR number and payment screenshot for Super Admin verification.',
  );
  const [qrImageDataUrl, setQrImageDataUrl] = useState('');
  const [qrFileName, setQrFileName] = useState('');

  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const toggleMap = (m: FreeFireMap) => {
    setMaps((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  };

  const handleBannerUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploadingBanner(true);
    try {
      const prepared = await prepareUploadedImage(file, { maxDim: 760 });
      if (prepared.dataUrl.length > 480_000) {
        throw new Error('Banner image is too large for proposal submission. Please pick a smaller image or a preset banner.');
      }
      setBannerUrl(prepared.dataUrl);
      setBannerFileName(prepared.fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process banner image.');
    } finally {
      setUploadingBanner(false);
      if (bannerInputRef.current) bannerInputRef.current.value = '';
    }
  };

  const handleQrUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploadingQr(true);
    try {
      const prepared = await prepareUploadedImage(file, { maxDim: 680, preserveCrispQr: true });
      if (prepared.dataUrl.length > 480_000) {
        throw new Error('QR image is too large for proposal submission. Upload a cleaner/smaller crop (under 480 KB).');
      }
      setQrImageDataUrl(prepared.dataUrl);
      setQrFileName(prepared.fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process QR image.');
    } finally {
      setUploadingQr(false);
      if (qrInputRef.current) qrInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');
    setNotice('');

    if (name.trim().length < 3) {
      setError('Tournament name must be at least 3 characters.');
      return;
    }
    if (maps.length === 0) {
      setError('Select at least one Free Fire map.');
      return;
    }
    if (minTeams > maxTeams) {
      setError('Minimum teams cannot exceed maximum teams.');
      return;
    }
    const combinedMediaBytes =
      (bannerUrl.startsWith('data:') ? bannerUrl.length : 0) + (qrImageDataUrl ? qrImageDataUrl.length : 0);
    if (combinedMediaBytes > 850_000) {
      setError('Combined uploaded banner and QR image size is too large. Choose a preset banner or smaller QR image.');
      return;
    }

    setSubmitting(true);
    const now = new Date().toISOString();
    const proposalId = makeSafeId('prop');
    const organizerName = (profile?.fullName || user.displayName || 'Organizer').slice(0, 80);

    try {
      await setDoc(doc(db, 'tournamentProposals', proposalId), {
        name: name.trim().slice(0, 100),
        bannerUrl: bannerUrl.trim().slice(0, 500_000),
        description: description.trim().slice(0, 2000),
        gameMode,
        maps,
        tournamentDate,
        matchTime: matchTime.trim().slice(0, 40),
        matchSchedule: matchSchedule.trim().slice(0, 1500),
        registrationOpenDate: registrationOpenDate || now.slice(0, 10),
        registrationCloseDate: registrationCloseDate || tournamentDate,
        entryFee: Math.max(0, Number(entryFee)),
        prizePool: Math.max(0, Number(prizePool)),
        maxTeams: Math.min(100, Math.max(2, Number(maxTeams))),
        minTeams: Math.min(100, Math.max(2, Number(minTeams))),
        numberOfMatches: Math.min(50, Math.max(1, Number(numberOfMatches))),
        rules: rules.trim().slice(0, 4000),
        ...(qrTitle.trim() ? { qrTitle: qrTitle.trim().slice(0, 120) } : {}),
        ...(qrUpiId.trim() ? { qrUpiId: qrUpiId.trim().slice(0, 120) } : {}),
        ...(qrInstructions.trim() ? { qrInstructions: qrInstructions.trim().slice(0, 1000) } : {}),
        ...(qrImageDataUrl ? { qrImageDataUrl: qrImageDataUrl.slice(0, 500_000) } : {}),
        ...(qrFileName ? { qrFileName: qrFileName.slice(0, 100) } : {}),
        contactInfo: contactInfo.trim().slice(0, 200),
        organizerId: user.uid,
        organizerName,
        organizerEmail: (user.email || '').slice(0, 160),
        approvalStatus: 'Pending Admin Approval',
        createdAt: now,
        updatedAt: now,
      });

      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        recipientUid: 'admin',
        recipientRole: 'admin',
        title: 'New Organizer Tournament Proposal',
        message: `${organizerName} submitted "${name.trim()}" (${gameMode}, Prize ₹${prizePool}) for Super Admin approval.`,
        category: 'Tournament',
        read: false,
        createdAt: now,
      });

      await logOrganizerAction(
        'SUBMIT_PROPOSAL',
        'tournamentProposal',
        `Submitted tournament proposal "${name.trim()}" for Super Admin review`,
        { targetId: proposalId, actorName: organizerName },
      );

      setNotice('Tournament proposal submitted! Status is now Pending Admin Approval.');
      setTimeout(() => {
        navigate('/organizer/proposals');
      }, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit tournament proposal.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <OrganizerLayout title="Create Tournament Proposal">
      <form onSubmit={(e) => void handleSubmit(e)} className="max-w-5xl space-y-6">
        <div className="p-4 rounded-xl bg-[#F5B82E]/10 border border-[#F5B82E]/30 text-xs text-[#FDE68A] leading-relaxed">
          All organizer-created tournaments are submitted with status <strong>Pending Admin Approval</strong>. Once the Super Admin approves your proposal, it is published on GH LEAGUES and unlocked in your My Tournaments panel. Payment approvals, official scoring, and room IDs/passwords remain strictly Super Admin only.
        </div>

        {notice && (
          <div className="p-3.5 rounded-xl bg-[#16A34A]/15 border border-[#16A34A]/35 text-sm text-[#86EFAC] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-sm text-[#FCA5A5] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}

        {/* Basic Info */}
        <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
          <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">1. Tournament Details</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament Name *</label>
              <input
                required
                minLength={3}
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Weekend Clash Squad Cup"
                className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Game Mode *</label>
              <select
                value={gameMode}
                onChange={(e) => setGameMode(e.target.value as 'Squad' | 'Duo' | 'Solo' | 'Clash Squad')}
                className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
              >
                <option value="Squad">Squad</option>
                <option value="Duo">Duo</option>
                <option value="Solo">Solo</option>
                <option value="Clash Squad">Clash Squad</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Description</label>
            <textarea
              rows={2}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Briefly describe the tournament format, highlights, and eligibility."
              className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
            />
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="space-y-3">
              <label className="block text-xs text-[#A1A1AA]">Tournament Banner</label>
              <select
                value={PRESET_BANNERS.some((b) => b.url === bannerUrl) ? bannerUrl : ''}
                onChange={(e) => {
                  if (e.target.value) {
                    setBannerUrl(e.target.value);
                    setBannerFileName('');
                  }
                }}
                className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
              >
                <option value="">Custom Uploaded Banner</option>
                {PRESET_BANNERS.map((b) => (
                  <option key={b.url} value={b.url}>{b.label}</option>
                ))}
              </select>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={bannerInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp"
                  onChange={(e) => void handleBannerUpload(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingBanner}
                  onClick={() => bannerInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] text-xs font-medium"
                >
                  <Upload className="w-3.5 h-3.5 text-[#F5B82E]" />
                  {uploadingBanner ? 'Optimizing...' : 'Upload Custom Banner'}
                </button>
                {bannerFileName && <span className="text-[11px] text-[#A1A1AA] truncate max-w-[200px]">{bannerFileName}</span>}
              </div>
            </div>
            <div className="rounded-xl overflow-hidden border border-[#27272F] bg-[#08080A] h-36">
              <img src={bannerUrl} alt="Banner Preview" className="w-full h-full object-cover" />
            </div>
          </div>
        </div>

        {/* Fees, Slots & Schedule */}
        <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
          <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">2. Entry Fees, Prize Pool & Schedule</h2>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Entry Fee (INR)</label>
              <input type="number" min={0} value={entryFee} onChange={(e) => setEntryFee(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Prize Pool (INR)</label>
              <input type="number" min={0} value={prizePool} onChange={(e) => setPrizePool(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Min Teams</label>
              <input type="number" min={2} max={100} value={minTeams} onChange={(e) => setMinTeams(Number(e.target.value))} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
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

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Registration Opens</label>
              <input type="date" value={registrationOpenDate} onChange={(e) => setRegistrationOpenDate(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Registration Closes</label>
              <input type="date" value={registrationCloseDate} onChange={(e) => setRegistrationCloseDate(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament Date *</label>
              <input required type="date" value={tournamentDate} onChange={(e) => setTournamentDate(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Start Time (IST)</label>
              <input value={matchTime} onChange={(e) => setMatchTime(e.target.value)} placeholder="19:30 IST" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Match Schedule Notes</label>
            <textarea
              rows={3}
              maxLength={1500}
              value={matchSchedule}
              onChange={(e) => setMatchSchedule(e.target.value)}
              placeholder="List match timings and maps..."
              className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament Rules</label>
              <textarea rows={4} maxLength={4000} value={rules} onChange={(e) => setRules(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Organizer Contact Details *</label>
              <input
                required
                maxLength={200}
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
                placeholder="WhatsApp / Discord / Email for Super Admin coordination"
                className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
              />
              <p className="text-[11px] text-[#71717A] mt-2">
                Note: Official scoring rules (placement, kill points, Booyah bonus) are standardized and managed by the Super Admin after approval.
              </p>
            </div>
          </div>
        </div>

        {/* Optional UPI QR Code */}
        <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-[#F5B82E]" />
            <div>
              <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">3. Payment UPI QR Code (Optional)</h2>
              <p className="text-xs text-[#71717A]">
                Attach a dedicated UPI QR code for this tournament. Only Super Admin reviews and approves player payments.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">QR Display Title</label>
                  <input value={qrTitle} onChange={(e) => setQrTitle(e.target.value)} placeholder="Tournament Official UPI" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">UPI ID (Optional)</label>
                  <input value={qrUpiId} onChange={(e) => setQrUpiId(e.target.value)} placeholder="name@upi" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Payment Instructions</label>
                <textarea rows={2} maxLength={1000} value={qrInstructions} onChange={(e) => setQrInstructions(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={qrInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp"
                  onChange={(e) => void handleQrUpload(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingQr}
                  onClick={() => qrInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] text-xs font-semibold"
                >
                  <Upload className="w-3.5 h-3.5 text-[#F5B82E]" />
                  {uploadingQr ? 'Optimizing...' : qrImageDataUrl ? 'Replace QR Code' : 'Upload UPI QR Code'}
                </button>
                {qrImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setQrImageDataUrl('');
                      setQrFileName('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DC2626]/30 text-[#EF4444] text-xs"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#27272F] bg-[#08080A] p-4 min-h-[180px]">
              {qrImageDataUrl ? (
                <div className="text-center space-y-2">
                  <div className="bg-white p-2 rounded-lg inline-block">
                    <img src={qrImageDataUrl} alt="QR Preview" className="w-32 h-32 object-contain" />
                  </div>
                  <div className="text-[11px] text-[#A1A1AA] truncate max-w-[160px]">{qrFileName}</div>
                </div>
              ) : (
                <div className="text-center text-[#71717A] space-y-1">
                  <QrCode className="w-8 h-8 mx-auto opacity-35" />
                  <div className="text-xs">No QR attached</div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => navigate('/organizer/dashboard')}
            className="px-4 py-2.5 rounded-lg border border-[#27272F] text-sm text-[#D4D4D8] hover:text-white"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#F5B82E] text-[#08080A] font-semibold text-sm hover:bg-[#E0A21B] disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Submitting Proposal...' : 'Submit for Super Admin Approval'}
          </button>
        </div>
      </form>
    </OrganizerLayout>
  );
}
