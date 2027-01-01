import { collection, doc, getDoc, getDocs, limit, onSnapshot, query, where } from 'firebase/firestore';
import { ArrowLeft, Calendar, Copy, Download, Eye, MapPin, QrCode, Shield, Trophy, Upload, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CountdownTimer } from '../components/CountdownTimer';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { PublicLayout } from '../components/PublicLayout';
import { getTournamentBanner } from '../lib/assets';
import { db } from '../lib/firebase';
import { downloadDataUrl } from '../lib/media';
import { buildLeaderboard, formatDate, formatINR } from '../lib/scoring';
import type { Match, MatchResult, Tournament, TournamentQrCode } from '../lib/types';

export function TournamentDetailPage() {
  const { tournamentId } = useParams();
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [qrDoc, setQrDoc] = useState<TournamentQrCode | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [matches, setMatches] = useState<Match[]>([]);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tournamentId) return;
    let active = true;

    async function load() {
      try {
        const [tSnap, mSnap] = await Promise.all([
          getDoc(doc(db, 'tournaments', tournamentId!)),
          getDocs(query(collection(db, 'matches'), where('tournamentId', '==', tournamentId!), limit(50))),
        ]);
        if (!active) return;
        if (tSnap.exists()) {
          const tData = { id: tSnap.id, ...tSnap.data() } as Tournament;
          setTournament(tData);
          if (tData.qrEnabled) {
            try {
              const qSnap = await getDoc(doc(db, 'tournamentQrCodes', tData.id));
              if (active && qSnap.exists() && qSnap.data().enabled) {
                setQrDoc(qSnap.data() as TournamentQrCode);
              }
            } catch (err) {
              console.error('QR load failed:', err);
            }
          }
        }
        setMatches(
          mSnap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as Match)
            .sort((a, b) => a.matchNumber - b.matchNumber),
        );
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    const unsub = onSnapshot(
      query(
        collection(db, 'matchResults'),
        where('tournamentId', '==', tournamentId),
        where('status', '==', 'published'),
        limit(200),
      ),
      (snap) => setResults(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MatchResult)),
      (err) => console.error(err),
    );

    return () => {
      active = false;
      unsub();
    };
  }, [tournamentId]);

  const leaderboard = useMemo(() => buildLeaderboard(results), [results]);

  if (loading) {
    return (
      <PublicLayout>
        <div className="max-w-[1280px] mx-auto px-6 py-20 text-center text-[#A1A1AA]">
          Loading tournament details...
        </div>
      </PublicLayout>
    );
  }

  if (!tournament) {
    return (
      <PublicLayout>
        <div className="max-w-[1280px] mx-auto px-6 py-20 text-center">
          <h1 className="font-display text-4xl font-bold text-[#F5F5F7] mb-4">Tournament Not Found</h1>
          <Link to="/tournaments" className="text-sm text-[#F5B82E] hover:underline">
            Back to tournaments
          </Link>
        </div>
      </PublicLayout>
    );
  }

  const slotsLeft = Math.max(0, tournament.maxTeams - (tournament.registeredCount || 0));

  return (
    <PublicLayout>
      <div className="relative h-[340px] border-b border-[#27272F] overflow-hidden">
        <img
          src={getTournamentBanner(tournament.bannerUrl, tournament.maps)}
          alt={tournament.name}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08080A] via-[#08080A]/70 to-black/30" />
        <div className="relative z-10 max-w-[1280px] mx-auto h-full px-6 py-8 flex flex-col justify-between">
          <Link to="/tournaments" className="inline-flex items-center gap-1.5 text-sm text-[#D4D4D8] hover:text-[#F5B82E] w-fit">
            <ArrowLeft className="w-4 h-4" /> All tournaments
          </Link>
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <div className="text-xs text-[#F5B82E] font-medium mb-2">
                {tournament.status} · {tournament.gameMode || 'Squad'} · {(tournament.maps || ['Bermuda']).join(', ')}
              </div>
              <h1 className="font-display text-4xl sm:text-6xl font-extrabold text-[#F5F5F7]">
                {tournament.name}
              </h1>
            </div>
            <Link
              to={`/player/tournaments?join=${tournament.id}`}
              className="px-6 py-3 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] transition-colors whitespace-nowrap w-fit"
            >
              Register Your Team
            </Link>
          </div>
        </div>
      </div>

      <section className="max-w-[1280px] mx-auto px-6 py-12 space-y-12">
        {/* Key Specs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 bg-[#111114] border border-[#27272F] rounded-xl p-6">
          <div>
            <div className="text-xs text-[#71717A] mb-1">Prize Pool</div>
            <div className="font-display text-3xl font-bold text-[#F5B82E] tabular-nums">{formatINR(tournament.prizePool)}</div>
          </div>
          <div>
            <div className="text-xs text-[#71717A] mb-1">Entry Fee</div>
            <div className="font-display text-3xl font-bold text-[#F5F5F7] tabular-nums">
              {tournament.entryFee === 0 ? 'Free' : formatINR(tournament.entryFee)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#71717A] mb-1">Team Slots</div>
            <div className="font-display text-3xl font-bold text-[#F5F5F7] tabular-nums">
              {tournament.registeredCount || 0} / {tournament.maxTeams}
            </div>
            <div className="text-xs text-[#A1A1AA]">{slotsLeft} open slots</div>
          </div>
          <div>
            <div className="text-xs text-[#71717A] mb-1">Starts In</div>
            <div className="mt-1">
              <CountdownTimer targetDate={tournament.tournamentDate} />
            </div>
            <div className="text-xs text-[#A1A1AA] mt-1">{formatDate(tournament.tournamentDate)} {tournament.matchTime || ''}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-8">
            <div>
              <h2 className="font-display text-3xl font-bold text-[#F5F5F7] mb-3">Overview & Rules</h2>
              <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4 text-sm text-[#D4D4D8] leading-relaxed">
                <p>{tournament.description || 'Official GH LEAGUES Free Fire tournament competition.'}</p>
                {tournament.rules && (
                  <div className="pt-4 border-t border-[#1E1E25] whitespace-pre-line text-[#A1A1AA]">
                    {tournament.rules}
                  </div>
                )}
              </div>
            </div>

            <div>
              <h2 className="font-display text-3xl font-bold text-[#F5F5F7] mb-3">Match Schedule</h2>
              <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-hidden">
                {matches.length === 0 ? (
                  <p className="p-6 text-sm text-[#71717A]">Match schedule will be published by administrators shortly.</p>
                ) : (
                  <div className="divide-y divide-[#1E1E25]">
                    {matches.map((m) => (
                      <div key={m.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <div className="font-semibold text-sm text-[#F5F5F7]">
                            Match {m.matchNumber} · {m.map}
                          </div>
                          <div className="text-xs text-[#71717A] mt-0.5 inline-flex items-center gap-3">
                            <span className="inline-flex items-center gap-1"><Calendar className="w-3 h-3" /> {formatDate(m.matchDate)}</span>
                            <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" /> {m.matchTime || 'TBD'}</span>
                          </div>
                        </div>
                        <span className="text-xs text-[#F5B82E] font-medium">{m.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
              <h3 className="font-display text-2xl font-bold text-[#F5F5F7] mb-4 inline-flex items-center gap-2">
                <Trophy className="w-5 h-5 text-[#F5B82E]" /> Prize Distribution
              </h3>
              <div className="space-y-3">
                {(tournament.prizeBreakdown && tournament.prizeBreakdown.length > 0
                  ? tournament.prizeBreakdown
                  : [
                      { rank: 1, label: '1st Place', amount: Math.round(tournament.prizePool * 0.6) },
                      { rank: 2, label: '2nd Place', amount: Math.round(tournament.prizePool * 0.3) },
                      { rank: 3, label: '3rd Place', amount: Math.round(tournament.prizePool * 0.1) },
                    ]
                ).map((tier) => (
                  <div key={tier.rank} className="flex items-center justify-between py-2 border-b border-[#1E1E25] last:border-b-0 text-sm">
                    <span className="text-[#D4D4D8]">{tier.label}</span>
                    <span className="font-mono font-semibold text-[#F5B82E] tabular-nums">{formatINR(tier.amount)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
              <h3 className="font-display text-2xl font-bold text-[#F5F5F7] mb-4 inline-flex items-center gap-2">
                <Shield className="w-5 h-5 text-[#F5B82E]" /> Scoring Formula
              </h3>
              <div className="text-xs text-[#A1A1AA] space-y-2">
                <div className="flex justify-between"><span>Kill Points</span><span className="font-mono text-[#F5F5F7]">+{tournament.scoringRules.killPointsPerKill} / kill</span></div>
                <div className="flex justify-between"><span>Booyah Bonus</span><span className="font-mono text-[#F5B82E]">+{tournament.scoringRules.booyahBonus} pts</span></div>
                <div className="pt-3 border-t border-[#1E1E25] grid grid-cols-2 gap-x-6 gap-y-1.5 font-mono tabular-nums">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((pos) => (
                    <div key={pos} className="flex justify-between">
                      <span>#{pos}</span>
                      <span className="text-[#F5F5F7]">{tournament.scoringRules.placementPoints[String(pos)] ?? 0} pts</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 text-xs text-[#A1A1AA] space-y-2">
              <div className="inline-flex items-center gap-1.5 text-[#F5F5F7] font-semibold text-sm">
                <Users className="w-4 h-4 text-[#F5B82E]" /> Room Details Policy
              </div>
              <p>
                Custom Room ID and password are only revealed inside the Player Portal after admin publication and registration confirmation.
              </p>
            </div>

            {tournament.entryFee > 0 && qrDoc && (
              <div className="bg-[#111114] border border-[#F5B82E]/35 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-[#F5B82E]" />
                  <h3 className="font-display text-xl font-bold text-[#F5F5F7]">
                    SCAN AND PAY – GH LEAGUES
                  </h3>
                </div>
                <div className="text-xs text-[#A1A1AA]">
                  Pay <span className="font-mono font-bold text-[#F5B82E]">{formatINR(tournament.entryFee)}</span> for{' '}
                  <span className="text-[#F5F5F7]">{tournament.name}</span>
                </div>
                <div className="bg-white p-3 rounded-xl flex justify-center">
                  <img
                    src={qrDoc.imageDataUrl}
                    alt={qrDoc.title}
                    className="w-44 h-44 object-contain"
                  />
                </div>
                {qrDoc.upiId && (
                  <div className="flex items-center justify-between gap-2 bg-[#08080A] border border-[#27272F] rounded-lg px-3 py-2 text-xs">
                    <span className="font-mono text-[#F5F5F7] truncate">{qrDoc.upiId}</span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(qrDoc.upiId || '');
                        setCopiedUpi(true);
                        setTimeout(() => setCopiedUpi(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 text-[#F5B82E] whitespace-nowrap shrink-0"
                    >
                      <Copy className="w-3 h-3" /> {copiedUpi ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
                {qrDoc.instructions && (
                  <p className="text-[11px] text-[#A1A1AA] whitespace-pre-line leading-relaxed">
                    {qrDoc.instructions}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setShowQrModal(true)}
                    className="inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold bg-[#17171C] border border-[#27272F] rounded-lg hover:border-[#F5B82E]"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#F5B82E]" /> View QR
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadDataUrl(qrDoc.imageDataUrl, `gh-leagues-qr-${tournament.id}.png`)}
                    className="inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold bg-[#17171C] border border-[#27272F] rounded-lg hover:border-[#F5B82E]"
                  >
                    <Download className="w-3.5 h-3.5 text-[#F5B82E]" /> Download
                  </button>
                </div>
                <Link
                  to={`/player/payment-upload?tournamentId=${tournament.id}`}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-xs rounded-lg hover:bg-[#E0A21B]"
                >
                  <Upload className="w-3.5 h-3.5" /> Submit Payment Details
                </Link>
              </div>
            )}
          </div>
        </div>

        <div>
          <h2 className="font-display text-3xl font-bold text-[#F5F5F7] mb-4">Live Standings</h2>
          <LeaderboardTable rows={leaderboard} title={`${tournament.name} Leaderboard`} />
        </div>
      </section>

      {showQrModal && qrDoc && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl p-6 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">{qrDoc.title}</h3>
              <button type="button" onClick={() => setShowQrModal(false)} className="p-1 text-[#A1A1AA] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-white p-4 rounded-xl flex justify-center">
              <img src={qrDoc.imageDataUrl} alt={qrDoc.title} className="w-72 h-72 object-contain" />
            </div>
            <div className="text-center text-xs text-[#A1A1AA]">
              {tournament.name} · Entry Fee <span className="font-mono text-[#F5B82E] font-bold">{formatINR(tournament.entryFee)}</span>
            </div>
            {qrDoc.upiId && <div className="text-center font-mono text-sm text-[#F5B82E]">{qrDoc.upiId}</div>}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => downloadDataUrl(qrDoc.imageDataUrl, `gh-leagues-qr-${tournament.id}.png`)}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 bg-[#17171C] border border-[#27272F] text-xs font-semibold rounded-lg"
              >
                <Download className="w-3.5 h-3.5" /> Download QR
              </button>
              <Link
                to={`/player/payment-upload?tournamentId=${tournament.id}`}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 bg-[#F5B82E] text-[#08080A] text-xs font-semibold rounded-lg"
              >
                <Upload className="w-3.5 h-3.5" /> Upload Proof
              </Link>
            </div>
          </div>
        </div>
      )}
    </PublicLayout>
  );
}
