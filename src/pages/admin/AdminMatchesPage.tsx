import { collection, deleteDoc, doc, getDocs, limit, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { KeyRound, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { logAdminAction } from '../../lib/adminAudit';
import { OperationType, db, handleFirestoreError, makeSafeId } from '../../lib/firebase';
import { formatDate } from '../../lib/scoring';
import type { FreeFireMap, Match, MatchStatus, Tournament, TournamentRegistration } from '../../lib/types';

const MAPS: FreeFireMap[] = ['Bermuda', 'Purgatory', 'Kalahari', 'Alpine', 'NeXTerra'];
const MATCH_STATUSES: MatchStatus[] = [
  'Upcoming',
  'Room Details Published',
  'Live',
  'Completed',
  'Results Published',
];

export function AdminMatchesPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [tournamentId, setTournamentId] = useState('');
  const [matchNumber, setMatchNumber] = useState(1);
  const [map, setMap] = useState<FreeFireMap>('Bermuda');
  const [matchDate, setMatchDate] = useState('');
  const [matchTime, setMatchTime] = useState('19:30 IST');
  const [notice, setNotice] = useState('');

  // Room publisher modal state
  const [roomMatch, setRoomMatch] = useState<Match | null>(null);
  const [roomId, setRoomId] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [roomNote, setRoomNote] = useState('Join 10 minutes before match start.');

  const load = async () => {
    const [tSnap, mSnap] = await Promise.all([
      getDocs(query(collection(db, 'tournaments'), limit(50))),
      getDocs(query(collection(db, 'matches'), limit(100))),
    ]);
    const tList = tSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament);
    setTournaments(tList);
    if (!tournamentId && tList.length) setTournamentId(tList[0].id);
    setMatches(
      mSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as Match)
        .sort((a, b) => b.matchDate.localeCompare(a.matchDate) || a.matchNumber - b.matchNumber),
    );
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const tour = tournaments.find((t) => t.id === tournamentId);
    if (!tour) return;
    const id = makeSafeId('match');
    const payload = {
      tournamentId: tour.id,
      tournamentName: tour.name,
      matchNumber: Number(matchNumber),
      map,
      matchDate: matchDate || new Date().toISOString().slice(0, 10),
      matchTime: matchTime.trim(),
      status: 'Upcoming' as MatchStatus,
      roomPublished: false,
      participatingTeamIds: [],
      createdAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'matches', id), payload);
      await logAdminAction('CREATE_MATCH', 'match', `Scheduled ${tour.name} Match #${matchNumber} (${map})`, id);
      setNotice(`Scheduled Match #${matchNumber} on ${map}.`);
      setMatchNumber((n) => n + 1);
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `matches/${id}`);
    }
  };

  const handlePublishRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!roomMatch) return;
    try {
      // Collect approved or paid participant captain UIDs for this tournament
      const regsSnap = await getDocs(
        query(collection(db, 'tournamentRegistrations'), where('tournamentId', '==', roomMatch.tournamentId), limit(100)),
      );
      const participantUids = Array.from(
        new Set(
          regsSnap.docs
            .map((d) => d.data() as TournamentRegistration)
            .filter((r) => r.approvalStatus === 'Approved' || r.paymentStatus === 'Successful')
            .map((r) => r.captainUid),
        ),
      );

      await setDoc(doc(db, 'matchRoomDetails', roomMatch.id), {
        matchId: roomMatch.id,
        tournamentId: roomMatch.tournamentId,
        roomId: roomId.trim().slice(0, 40),
        roomPassword: roomPassword.trim().slice(0, 40),
        note: roomNote.trim().slice(0, 300),
        published: true,
        participantUids,
        updatedAt: new Date().toISOString(),
      });

      await updateDoc(doc(db, 'matches', roomMatch.id), {
        roomPublished: true,
        status: 'Room Details Published',
      });

      await logAdminAction('PUBLISH_ROOM', 'match', `Published custom room details for Match #${roomMatch.matchNumber}`, roomMatch.id);
      setNotice(`Room details published securely to ${participantUids.length} verified squad captain(s).`);
      setRoomMatch(null);
      setRoomId('');
      setRoomPassword('');
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `matchRoomDetails/${roomMatch.id}`);
    }
  };

  const handleStatusChange = async (m: Match, status: MatchStatus) => {
    await updateDoc(doc(db, 'matches', m.id), { status });
    await load();
  };

  const handleDelete = async (m: Match) => {
    if (!window.confirm(`Delete Match #${m.matchNumber}?`)) return;
    await deleteDoc(doc(db, 'matches', m.id));
    await load();
  };

  return (
    <AdminLayout title="Match Management">
      <div className="space-y-6">
        {notice && (
          <div className="p-3 rounded-lg bg-[#F5B82E]/15 border border-[#F5B82E]/30 text-sm text-[#FDE68A]">
            {notice}
          </div>
        )}

        <form onSubmit={handleCreate} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 grid grid-cols-1 md:grid-cols-6 gap-4 items-end">
          <div className="md:col-span-2">
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament</label>
            <select required value={tournamentId} onChange={(e) => setTournamentId(e.target.value)} className="w-full px-3 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
              {tournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Match #</label>
            <input type="number" min={1} value={matchNumber} onChange={(e) => setMatchNumber(Number(e.target.value))} className="w-full px-3 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Map</label>
            <select value={map} onChange={(e) => setMap(e.target.value as FreeFireMap)} className="w-full px-3 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
              {MAPS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Date</label>
            <input type="date" required value={matchDate} onChange={(e) => setMatchDate(e.target.value)} className="w-full px-3 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
          </div>
          <button type="submit" disabled={!tournaments.length} className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] disabled:opacity-40">
            <Plus className="w-4 h-4" /> Add Match
          </button>
        </form>

        <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                <th className="py-3 px-4 text-left">Tournament</th>
                <th className="py-3 px-3 text-center">Match #</th>
                <th className="py-3 px-4 text-left">Map</th>
                <th className="py-3 px-4 text-left">Date</th>
                <th className="py-3 px-4 text-left">Status</th>
                <th className="py-3 px-4 text-right">Room & Actions</th>
              </tr>
            </thead>
            <tbody>
              {matches.length === 0 ? (
                <tr><td colSpan={6} className="py-10 text-center text-[#71717A]">No matches scheduled yet.</td></tr>
              ) : (
                matches.map((m) => (
                  <tr key={m.id} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                    <td className="py-3 px-4 font-semibold text-[#F5F5F7]">{m.tournamentName}</td>
                    <td className="py-3 px-3 text-center font-mono">M{m.matchNumber}</td>
                    <td className="py-3 px-4 text-[#D4D4D8]">{m.map}</td>
                    <td className="py-3 px-4 text-xs text-[#A1A1AA]">{formatDate(m.matchDate)} {m.matchTime}</td>
                    <td className="py-3 px-4">
                      <select
                        value={m.status}
                        onChange={(e) => handleStatusChange(m, e.target.value as MatchStatus)}
                        className="px-2 py-1 bg-[#08080A] border border-[#27272F] rounded text-xs text-[#F5B82E]"
                      >
                        {MATCH_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => setRoomMatch(m)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] rounded-lg text-[#F5F5F7]"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[#F5B82E]" /> {m.roomPublished ? 'Update Room' : 'Publish Room'}
                      </button>
                      <button type="button" onClick={() => handleDelete(m)} className="p-1.5 text-[#A1A1AA] hover:text-[#EF4444]" aria-label="Delete match">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Publish Room Modal */}
        {roomMatch && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
            <form onSubmit={handlePublishRoom} className="w-full max-w-md bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
              <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">
                Publish Room Details — {roomMatch.tournamentName} M{roomMatch.matchNumber}
              </h3>
              <p className="text-xs text-[#A1A1AA]">
                Credentials are stored privately and visible only to verified registered squad captains.
              </p>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Custom Room ID</label>
                <input required value={roomId} onChange={(e) => setRoomId(e.target.value)} placeholder="94827165" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg font-mono text-sm" />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Room Password</label>
                <input required value={roomPassword} onChange={(e) => setRoomPassword(e.target.value)} placeholder="GHL2027" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg font-mono text-sm" />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Admin Note</label>
                <input value={roomNote} onChange={(e) => setRoomNote(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRoomMatch(null)} className="px-4 py-2 text-sm border border-[#27272F] rounded-lg">Cancel</button>
                <button type="submit" className="px-5 py-2 text-sm font-semibold bg-[#F5B82E] text-[#08080A] rounded-lg">Publish Securely</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
