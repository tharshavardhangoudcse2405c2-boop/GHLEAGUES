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
  Ban,
  BellRing,
  CheckCircle2,
  KeyRound,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { ConfirmModal } from '../../components/ConfirmModal';
import { useAuth } from '../../context/AuthContext';
import { logAdminAction } from '../../lib/adminAudit';
import { db, makeSafeId } from '../../lib/firebase';
import {
  buildRoomNotificationBody,
  makeReminderDedupeId,
  parseMatchStartIST,
} from '../../lib/reminders';
import { formatDate } from '../../lib/scoring';
import type {
  FreeFireMap,
  Match,
  MatchNotification,
  MatchNotificationType,
  MatchRoomDetails,
  MatchStatus,
  Team,
  Tournament,
  TournamentRegistration,
} from '../../lib/types';

const MAPS: FreeFireMap[] = ['Bermuda', 'Purgatory', 'Kalahari', 'Alpine', 'NeXTerra'];
const MATCH_STATUSES: MatchStatus[] = [
  'Upcoming',
  'Room Details Published',
  'Live',
  'Completed',
  'Results Published',
  'Cancelled',
];

const CONFIRMED_APPROVAL = new Set(['Approved', 'Confirmed', 'Registration Confirmed']);
const CONFIRMED_PAYMENT = new Set(['Approved', 'Successful']);

export function AdminMatchesPage() {
  const { user } = useAuth();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [tournamentId, setTournamentId] = useState('');
  const [matchNumber, setMatchNumber] = useState(1);
  const [map, setMap] = useState<FreeFireMap>('Bermuda');
  const [matchDate, setMatchDate] = useState('');
  const [matchTime, setMatchTime] = useState('19:30 IST');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [emailConfigured, setEmailConfigured] = useState(false);

  // Edit match modal
  const [editMatch, setEditMatch] = useState<Match | null>(null);
  const [editMap, setEditMap] = useState<FreeFireMap>('Bermuda');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('19:30 IST');
  const [editNumber, setEditNumber] = useState(1);

  // Cancel / Delete confirmation modals
  const [cancelMatchTarget, setCancelMatchTarget] = useState<Match | null>(null);
  const [deleteMatchTarget, setDeleteMatchTarget] = useState<{ match: Match; hasResults: boolean } | null>(null);
  const [removeRoomTarget, setRemoveRoomTarget] = useState<Match | null>(null);
  const [busy, setBusy] = useState(false);

  // Room publisher modal state
  const [roomMatch, setRoomMatch] = useState<Match | null>(null);
  const [roomId, setRoomId] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [roomNote, setRoomNote] = useState('Join custom lobby 10 minutes before match start.');
  const [roomDate, setRoomDate] = useState('');
  const [roomTime, setRoomTime] = useState('19:30 IST');
  const [remind30, setRemind30] = useState(true);
  const [remind10, setRemind10] = useState(true);
  const [remind0, setRemind0] = useState(true);
  const [roomAlreadyPublished, setRoomAlreadyPublished] = useState(false);

  const load = async () => {
    try {
      const [tSnap, mSnap] = await Promise.all([
        getDocs(query(collection(db, 'tournaments'), limit(60))),
        getDocs(query(collection(db, 'matches'), limit(120))),
      ]);
      const tList = tSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament);
      setTournaments(tList);
      if (!tournamentId && tList.length) setTournamentId(tList[0].id);
      setMatches(
        mSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Match)
          .sort((a, b) => (b.matchDate || '').localeCompare(a.matchDate || '') || a.matchNumber - b.matchNumber),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load matches.');
    }
  };

  useEffect(() => {
    void load();
    fetch('/api/config/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.emailConfigured === 'boolean') setEmailConfigured(d.emailConfigured);
      })
      .catch(() => {});
  }, []);

  const collectEligibleParticipantUids = async (tourId: string): Promise<string[]> => {
    const regsSnap = await getDocs(
      query(collection(db, 'tournamentRegistrations'), where('tournamentId', '==', tourId), limit(150)),
    );
    const confirmedRegs = regsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as TournamentRegistration)
      .filter(
        (r) =>
          CONFIRMED_APPROVAL.has(r.approvalStatus) || CONFIRMED_PAYMENT.has(r.paymentStatus),
      );

    const uids = new Set<string>();
    const teamIds = new Set<string>();
    confirmedRegs.forEach((r) => {
      if (r.captainUid) uids.add(r.captainUid);
      if (r.teamId) teamIds.add(r.teamId);
    });

    // Include ALL registered squad members from each confirmed team doc
    await Promise.all(
      Array.from(teamIds).map(async (tid) => {
        try {
          const tSnap = await getDoc(doc(db, 'teams', tid));
          if (tSnap.exists()) {
            const tm = tSnap.data() as Team;
            if (tm.captainUid) uids.add(tm.captainUid);
            (tm.memberUids || []).forEach((u) => {
              if (u) uids.add(u);
            });
          }
        } catch {
          // Continue notifying remaining squads
        }
      }),
    );

    return Array.from(uids);
  };

  const scheduleRoomNotifications = async (params: {
    match: Match;
    matchDate: string;
    matchTime: string;
    roomId: string;
    roomPassword: string;
    participantUids: string[];
    reminderMinutes: number[];
    isUpdate: boolean;
  }) => {
    const nowIso = new Date().toISOString();
    const startDate = parseMatchStartIST(params.matchDate, params.matchTime);
    const nowMs = Date.now();

    const body = buildRoomNotificationBody({
      tournamentName: params.match.tournamentName,
      matchNumber: params.match.matchNumber,
      map: params.match.map,
      matchDate: params.matchDate,
      matchTime: params.matchTime,
      roomId: params.roomId,
      roomPassword: params.roomPassword,
      heading: params.isUpdate
        ? 'GH LEAGUES – ROOM DETAILS UPDATED'
        : 'GH LEAGUES – ROOM DETAILS PUBLISHED',
    });

    const emailStatus: MatchNotification['channelEmailStatus'] = emailConfigured
      ? 'queued'
      : 'not_configured';

    for (const uid of params.participantUids) {
      // 1. Immediate Room Published / Updated notification
      const pubType: MatchNotificationType = params.isUpdate ? 'match_updated' : 'room_published';
      const pubDocId = makeReminderDedupeId(params.match.id, uid, pubType);
      await setDoc(doc(db, 'matchNotifications', pubDocId), {
        userId: uid,
        tournamentId: params.match.tournamentId,
        tournamentName: params.match.tournamentName,
        matchId: params.match.id,
        matchNumber: params.match.matchNumber,
        map: params.match.map,
        matchDate: params.matchDate,
        matchTime: params.matchTime,
        notificationType: pubType,
        title: params.isUpdate
          ? `Room Updated: ${params.match.tournamentName} M${params.match.matchNumber}`
          : `Room Published: ${params.match.tournamentName} M${params.match.matchNumber}`,
        message: body,
        scheduledAt: nowIso,
        sentAt: nowIso,
        deliveryStatus: 'sent',
        channelInApp: 'delivered',
        channelEmailStatus: emailStatus,
        channelPushStatus: 'not_granted',
        read: false,
        createdAt: nowIso,
      });

      // Mirror to player notifications inbox
      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        recipientUid: uid,
        title: params.isUpdate
          ? `Room Updated — M${params.match.matchNumber}`
          : `Room ID Published — M${params.match.matchNumber}`,
        message: `${params.match.tournamentName} (${params.match.map}) · Room ID: ${params.roomId} · Password: ${params.roomPassword}`,
        category: 'Room Details',
        read: false,
        createdAt: nowIso,
      });

      // 2. Scheduled reminders (30m, 10m, 0m) — idempotent doc IDs
      if (startDate) {
        for (const mins of params.reminderMinutes) {
          const type: MatchNotificationType =
            mins === 30 ? 'reminder_30m' : mins === 10 ? 'reminder_10m' : 'match_start';
          const scheduledMs = startDate.getTime() - mins * 60 * 1000;
          if (scheduledMs <= nowMs - 5 * 60 * 1000) continue;
          const remId = makeReminderDedupeId(params.match.id, uid, type);
          const heading =
            mins === 0
              ? 'GH LEAGUES – MATCH STARTING NOW'
              : `GH LEAGUES – ${mins} MINUTE MATCH REMINDER`;
          await setDoc(doc(db, 'matchNotifications', remId), {
            userId: uid,
            tournamentId: params.match.tournamentId,
            tournamentName: params.match.tournamentName,
            matchId: params.match.id,
            matchNumber: params.match.matchNumber,
            map: params.match.map,
            matchDate: params.matchDate,
            matchTime: params.matchTime,
            notificationType: type,
            title:
              mins === 0
                ? `Match Starting Now: M${params.match.matchNumber}`
                : `${mins}m Reminder: ${params.match.tournamentName} M${params.match.matchNumber}`,
            message: buildRoomNotificationBody({
              tournamentName: params.match.tournamentName,
              matchNumber: params.match.matchNumber,
              map: params.match.map,
              matchDate: params.matchDate,
              matchTime: params.matchTime,
              roomId: params.roomId,
              roomPassword: params.roomPassword,
              heading,
            }),
            scheduledAt: new Date(scheduledMs).toISOString(),
            deliveryStatus: 'scheduled',
            channelInApp: 'pending',
            channelEmailStatus: emailStatus,
            channelPushStatus: 'not_granted',
            read: false,
            createdAt: nowIso,
          });
        }
      }
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const tour = tournaments.find((t) => t.id === tournamentId);
    if (!tour) return;
    setError('');
    setNotice('');
    const id = makeSafeId('match');
    const payload = {
      tournamentId: tour.id,
      tournamentName: tour.name,
      matchNumber: Number(matchNumber),
      map,
      matchDate: matchDate || new Date().toISOString().slice(0, 10),
      matchTime: matchTime.trim() || '19:30 IST',
      status: 'Upcoming' as MatchStatus,
      roomPublished: false,
      participatingTeamIds: [],
      reminderMinutes: [30, 10, 0],
      createdAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'matches', id), payload);
      await logAdminAction('CREATE_MATCH', 'match', `Scheduled ${tour.name} Match #${matchNumber} (${map})`, id);
      setNotice(`Scheduled Match #${matchNumber} on ${map}.`);
      setMatchNumber((n) => n + 1);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create match.');
    }
  };

  const openEditMatch = (m: Match) => {
    setEditMatch(m);
    setEditMap(m.map);
    setEditDate(m.matchDate || '');
    setEditTime(m.matchTime || '19:30 IST');
    setEditNumber(m.matchNumber);
  };

  const handleSaveMatchEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editMatch) return;
    setBusy(true);
    setError('');
    setNotice('');
    const timeChanged = editDate !== editMatch.matchDate || editTime.trim() !== (editMatch.matchTime || '');
    try {
      await updateDoc(doc(db, 'matches', editMatch.id), {
        map: editMap,
        matchDate: editDate,
        matchTime: editTime.trim(),
        matchNumber: Number(editNumber),
        updatedAt: new Date().toISOString(),
      });

      // Reschedule pending matchNotifications if date/time changed
      if (timeChanged) {
        const startDate = parseMatchStartIST(editDate, editTime.trim());
        if (startDate) {
          const notifSnap = await getDocs(
            query(collection(db, 'matchNotifications'), where('matchId', '==', editMatch.id), limit(200)),
          );
          await Promise.all(
            notifSnap.docs.map(async (nd) => {
              const n = nd.data() as MatchNotification;
              if (n.deliveryStatus !== 'scheduled') return;
              const offsetMins =
                n.notificationType === 'reminder_30m' ? 30 : n.notificationType === 'reminder_10m' ? 10 : 0;
              await updateDoc(doc(db, 'matchNotifications', nd.id), {
                matchDate: editDate,
                matchTime: editTime.trim(),
                scheduledAt: new Date(startDate.getTime() - offsetMins * 60 * 1000).toISOString(),
              });
            }),
          );
        }
      }

      await logAdminAction('UPDATE_MATCH', 'match', `Updated Match #${editNumber} (${editMap})`, editMatch.id);
      setNotice(`Updated Match #${editNumber}${timeChanged ? ' and rescheduled pending reminders.' : '.'}`);
      setEditMatch(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update match.');
    } finally {
      setBusy(false);
    }
  };

  const openRoomModal = async (m: Match) => {
    setRoomMatch(m);
    setRoomDate(m.matchDate || new Date().toISOString().slice(0, 10));
    setRoomTime(m.matchTime || '19:30 IST');
    setRoomId('');
    setRoomPassword('');
    setRoomNote('Join custom lobby 10 minutes before match start.');
    setRoomAlreadyPublished(Boolean(m.roomPublished));
    const rmMins = m.reminderMinutes || [30, 10, 0];
    setRemind30(rmMins.includes(30));
    setRemind10(rmMins.includes(10));
    setRemind0(rmMins.includes(0));
    try {
      const snap = await getDoc(doc(db, 'matchRoomDetails', m.id));
      if (snap.exists()) {
        const d = snap.data() as MatchRoomDetails;
        setRoomId(d.roomId || '');
        setRoomPassword(d.roomPassword || '');
        setRoomNote(d.note || '');
        setRoomAlreadyPublished(Boolean(d.published));
        if (d.matchDate) setRoomDate(d.matchDate);
        if (d.matchTime) setRoomTime(d.matchTime);
        if (Array.isArray(d.reminderMinutes)) {
          setRemind30(d.reminderMinutes.includes(30));
          setRemind10(d.reminderMinutes.includes(10));
          setRemind0(d.reminderMinutes.includes(0));
        }
      }
    } catch {
      // Fresh room entry
    }
  };

  const persistRoomDetails = async (publishNow: boolean) => {
    if (!roomMatch || !user) return;
    if (!roomId.trim() || !roomPassword.trim()) {
      setError('Both Room ID and Room Password are required.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    const reminderMinutes = [
      ...(remind30 ? [30] : []),
      ...(remind10 ? [10] : []),
      ...(remind0 ? [0] : []),
    ];
    const now = new Date().toISOString();
    try {
      const participantUids = publishNow
        ? await collectEligibleParticipantUids(roomMatch.tournamentId)
        : [];

      await setDoc(
        doc(db, 'matchRoomDetails', roomMatch.id),
        {
          matchId: roomMatch.id,
          tournamentId: roomMatch.tournamentId,
          tournamentName: roomMatch.tournamentName,
          matchNumber: roomMatch.matchNumber,
          map: roomMatch.map,
          matchDate: roomDate,
          matchTime: roomTime.trim(),
          roomId: roomId.trim().slice(0, 40),
          roomPassword: roomPassword.trim().slice(0, 40),
          note: roomNote.trim().slice(0, 300),
          published: publishNow,
          publishedBy: publishNow ? user.uid : undefined,
          publishedAt: publishNow ? now : undefined,
          participantUids: publishNow ? participantUids : [],
          reminderMinutes,
          updatedAt: now,
        },
        { merge: true },
      );

      await updateDoc(doc(db, 'matches', roomMatch.id), {
        matchDate: roomDate,
        matchTime: roomTime.trim(),
        roomPublished: publishNow,
        reminderMinutes,
        status: publishNow ? 'Room Details Published' : roomMatch.status,
        updatedAt: now,
      });

      if (publishNow) {
        await scheduleRoomNotifications({
          match: roomMatch,
          matchDate: roomDate,
          matchTime: roomTime.trim(),
          roomId: roomId.trim(),
          roomPassword: roomPassword.trim(),
          participantUids,
          reminderMinutes,
          isUpdate: roomAlreadyPublished,
        });
        await logAdminAction(
          roomAlreadyPublished ? 'UPDATE_ROOM' : 'PUBLISH_ROOM',
          'match',
          `${roomAlreadyPublished ? 'Updated' : 'Published'} room details for Match #${roomMatch.matchNumber} to ${participantUids.length} confirmed player(s)`,
          roomMatch.id,
        );
        setNotice(
          `Room details ${roomAlreadyPublished ? 'updated' : 'published'} to ${participantUids.length} confirmed captain(s) & squad member(s), with reminders scheduled (${reminderMinutes.map((x) => `${x}m`).join(', ') || 'none'}).${
            emailConfigured ? '' : ' Note: Email SMTP is not configured, so reminders are delivered in-app (and browser push when enabled).'
          }`,
        );
      } else {
        await logAdminAction('SAVE_ROOM_DRAFT', 'match', `Saved draft room details for Match #${roomMatch.matchNumber}`, roomMatch.id);
        setNotice(`Saved draft room details for Match #${roomMatch.matchNumber} (not yet visible to players).`);
      }

      setRoomMatch(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save room details.');
    } finally {
      setBusy(false);
    }
  };

  const confirmRemoveRoom = async () => {
    if (!removeRoomTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await deleteDoc(doc(db, 'matchRoomDetails', removeRoomTarget.id));
      await updateDoc(doc(db, 'matches', removeRoomTarget.id), {
        roomPublished: false,
        status: removeRoomTarget.status === 'Room Details Published' ? 'Upcoming' : removeRoomTarget.status,
      });
      await logAdminAction('REMOVE_ROOM', 'match', `Removed room details for Match #${removeRoomTarget.matchNumber}`, removeRoomTarget.id);
      setNotice(`Removed room details for Match #${removeRoomTarget.matchNumber}.`);
      setRemoveRoomTarget(null);
      setRoomMatch(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove room details.');
    } finally {
      setBusy(false);
    }
  };

  const confirmCancelMatch = async (reason: string) => {
    if (!cancelMatchTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await updateDoc(doc(db, 'matches', cancelMatchTarget.id), {
        status: 'Cancelled',
        roomPublished: false,
        updatedAt: new Date().toISOString(),
      });
      // Cancel all pending reminders for this match
      const notifSnap = await getDocs(
        query(collection(db, 'matchNotifications'), where('matchId', '==', cancelMatchTarget.id), limit(200)),
      );
      await Promise.all(
        notifSnap.docs.map(async (nd) => {
          const n = nd.data() as MatchNotification;
          if (n.deliveryStatus === 'scheduled') {
            await updateDoc(doc(db, 'matchNotifications', nd.id), {
              deliveryStatus: 'cancelled',
              channelInApp: 'cancelled',
            });
          }
        }),
      );
      await logAdminAction('CANCEL_MATCH', 'match', `Cancelled Match #${cancelMatchTarget.matchNumber}: ${reason}`, cancelMatchTarget.id);
      setNotice(`Cancelled Match #${cancelMatchTarget.matchNumber} and stopped pending reminders.`);
      setCancelMatchTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel match.');
    } finally {
      setBusy(false);
    }
  };

  const requestDeleteMatch = async (m: Match) => {
    setError('');
    try {
      const resSnap = await getDocs(
        query(collection(db, 'matchResults'), where('matchId', '==', m.id), limit(3)),
      );
      setDeleteMatchTarget({ match: m, hasResults: !resSnap.empty });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check match results.');
    }
  };

  const confirmDeleteMatch = async () => {
    if (!deleteMatchTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    const { match, hasResults } = deleteMatchTarget;
    try {
      if (hasResults) {
        await updateDoc(doc(db, 'matches', match.id), {
          status: 'Cancelled',
          updatedAt: new Date().toISOString(),
        });
        setNotice(`Match #${match.matchNumber} has recorded results, so it was marked Cancelled instead of deleted.`);
      } else {
        await deleteDoc(doc(db, 'matches', match.id));
        try {
          await deleteDoc(doc(db, 'matchRoomDetails', match.id));
        } catch {
          // May not exist
        }
        await logAdminAction('DELETE_MATCH', 'match', `Deleted Match #${match.matchNumber}`, match.id);
        setNotice(`Deleted Match #${match.matchNumber}.`);
      }
      setDeleteMatchTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete match.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (m: Match, status: MatchStatus) => {
    setError('');
    try {
      await updateDoc(doc(db, 'matches', m.id), { status, updatedAt: new Date().toISOString() });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update match status.');
    }
  };

  return (
    <AdminLayout title="Match Management & Room Reminders">
      <div className="space-y-6">
        {notice && (
          <div className="p-3.5 rounded-xl bg-[#16A34A]/15 border border-[#16A34A]/35 text-sm text-[#86EFAC] flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}
            </span>
            <button type="button" onClick={() => setNotice('')} className="p-1 opacity-75 hover:opacity-100"><X className="w-4 h-4" /></button>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-sm text-[#FCA5A5] flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error}
            </span>
            <button type="button" onClick={() => setError('')} className="p-1 opacity-75 hover:opacity-100"><X className="w-4 h-4" /></button>
          </div>
        )}

        <form onSubmit={handleCreate} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 grid grid-cols-1 md:grid-cols-7 gap-4 items-end">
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
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Time (IST)</label>
            <input value={matchTime} onChange={(e) => setMatchTime(e.target.value)} placeholder="19:30 IST" className="w-full px-3 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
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
                <th className="py-3 px-3 text-left">Map</th>
                <th className="py-3 px-3 text-left">Date / Time (IST)</th>
                <th className="py-3 px-3 text-left">Status</th>
                <th className="py-3 px-4 text-right">Room &amp; Actions</th>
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
                    <td className="py-3 px-3 text-[#D4D4D8]">{m.map}</td>
                    <td className="py-3 px-3 text-xs text-[#A1A1AA]">{formatDate(m.matchDate)} {m.matchTime}</td>
                    <td className="py-3 px-3">
                      <select
                        value={m.status}
                        onChange={(e) => void handleStatusChange(m, e.target.value as MatchStatus)}
                        className="px-2 py-1 bg-[#08080A] border border-[#27272F] rounded text-xs text-[#F5B82E]"
                      >
                        {MATCH_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => void openRoomModal(m)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] rounded-lg text-[#F5F5F7]"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[#F5B82E]" />
                        {m.roomPublished ? 'Room Details' : 'Set Room'}
                      </button>
                      <button type="button" onClick={() => openEditMatch(m)} className="p-1.5 text-[#A1A1AA] hover:text-[#F5B82E]" title="Edit match">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => setCancelMatchTarget(m)} className="p-1.5 text-[#A1A1AA] hover:text-[#FB923C]" title="Cancel match">
                        <Ban className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => void requestDeleteMatch(m)} className="p-1.5 text-[#A1A1AA] hover:text-[#EF4444]" title="Delete match">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Edit Match Modal */}
        {editMatch && (
          <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
            <form onSubmit={handleSaveMatchEdit} className="w-full max-w-md bg-[#111114] border border-[#27272F] rounded-2xl p-6 space-y-4">
              <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">
                Edit Match — {editMatch.tournamentName}
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1">Match #</label>
                  <input type="number" min={1} value={editNumber} onChange={(e) => setEditNumber(Number(e.target.value))} className="w-full px-3 py-2 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1">Map</label>
                  <select value={editMap} onChange={(e) => setEditMap(e.target.value as FreeFireMap)} className="w-full px-3 py-2 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
                    {MAPS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1">Date</label>
                  <input type="date" required value={editDate} onChange={(e) => setEditDate(e.target.value)} className="w-full px-3 py-2 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1">Start Time (IST)</label>
                  <input value={editTime} onChange={(e) => setEditTime(e.target.value)} className="w-full px-3 py-2 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                </div>
              </div>
              <p className="text-[11px] text-[#71717A]">
                Changing the date or time automatically reschedules all pending reminders for this match.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditMatch(null)} className="px-4 py-2 text-xs border border-[#27272F] rounded-lg">Cancel</button>
                <button type="submit" disabled={busy} className="px-5 py-2 text-xs font-semibold bg-[#F5B82E] text-[#08080A] rounded-lg">Save Match</button>
              </div>
            </form>
          </div>
        )}

        {/* Room Details & Automatic Reminder Modal */}
        {roomMatch && (
          <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
            <div className="w-full max-w-lg bg-[#111114] border border-[#27272F] rounded-2xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs text-[#F5B82E] font-semibold">
                    <BellRing className="w-3.5 h-3.5" /> Room Details &amp; Auto Reminders
                  </div>
                  <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">
                    {roomMatch.tournamentName} — M{roomMatch.matchNumber} ({roomMatch.map})
                  </h3>
                </div>
                <button type="button" onClick={() => setRoomMatch(null)} className="p-1 text-[#A1A1AA] hover:text-white"><X className="w-5 h-5" /></button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1">Match Date</label>
                  <input type="date" value={roomDate} onChange={(e) => setRoomDate(e.target.value)} className="w-full px-3 py-2 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1">Start Time (IST)</label>
                  <input value={roomTime} onChange={(e) => setRoomTime(e.target.value)} placeholder="19:30 IST" className="w-full px-3 py-2 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1">Custom Room ID *</label>
                  <input value={roomId} onChange={(e) => setRoomId(e.target.value)} placeholder="94827165" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg font-mono text-sm" />
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1">Room Password *</label>
                  <input value={roomPassword} onChange={(e) => setRoomPassword(e.target.value)} placeholder="GHL2027" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg font-mono text-sm" />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Lobby Note</label>
                <input value={roomNote} onChange={(e) => setRoomNote(e.target.value)} className="w-full px-3.5 py-2 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
              </div>

              <div className="bg-[#08080A] border border-[#27272F] rounded-xl p-3.5 space-y-2">
                <div className="text-xs font-semibold text-[#D4D4D8]">Automatic Match Reminders (Asia/Kolkata IST)</div>
                <div className="flex flex-wrap gap-4 text-xs text-[#A1A1AA]">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={remind30} onChange={(e) => setRemind30(e.target.checked)} className="accent-[#F5B82E]" />
                    30 min before
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={remind10} onChange={(e) => setRemind10(e.target.checked)} className="accent-[#F5B82E]" />
                    10 min before
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={remind0} onChange={(e) => setRemind0(e.target.checked)} className="accent-[#F5B82E]" />
                    At match start
                  </label>
                </div>
                <p className="text-[11px] text-[#71717A]">
                  Sent only to confirmed squads (captains &amp; all registered team members). In-app reminders are always delivered; email status: {emailConfigured ? 'configured' : 'not configured (SMTP env vars missing)'}.
                </p>
              </div>

              <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
                {roomAlreadyPublished ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setRemoveRoomTarget(roomMatch)}
                    className="px-3 py-2 text-xs font-medium text-[#EF4444] border border-[#DC2626]/40 rounded-lg hover:bg-[#DC2626]/10"
                  >
                    Remove Room
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void persistRoomDetails(false)}
                    className="px-3.5 py-2 text-xs font-medium border border-[#27272F] rounded-lg hover:border-[#F5B82E]"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void persistRoomDetails(true)}
                    className="px-4 py-2 text-xs font-semibold bg-[#F5B82E] text-[#08080A] rounded-lg hover:bg-[#E0A21B]"
                  >
                    {busy ? 'Publishing...' : roomAlreadyPublished ? 'Update & Notify' : 'Publish & Notify'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(cancelMatchTarget)}
        title="Cancel Match"
        message={`Cancel Match #${cancelMatchTarget?.matchNumber || ''} (${cancelMatchTarget?.map || ''}) and stop all pending reminders?`}
        confirmLabel="Cancel Match"
        tone="warning"
        requireReason
        reasonLabel="Cancellation reason"
        busy={busy}
        onCancel={() => setCancelMatchTarget(null)}
        onConfirm={(reason) => void confirmCancelMatch(reason)}
      />

      <ConfirmModal
        open={Boolean(deleteMatchTarget)}
        title={deleteMatchTarget?.hasResults ? 'Cancel Match (Has Results)' : 'Delete Match'}
        message={
          deleteMatchTarget?.hasResults
            ? `Match #${deleteMatchTarget.match.matchNumber} has recorded results, so it will be marked Cancelled to preserve leaderboard history.`
            : `Permanently delete Match #${deleteMatchTarget?.match.matchNumber || ''}?`
        }
        confirmLabel={deleteMatchTarget?.hasResults ? 'Mark Cancelled' : 'Delete Match'}
        tone={deleteMatchTarget?.hasResults ? 'warning' : 'danger'}
        busy={busy}
        onCancel={() => setDeleteMatchTarget(null)}
        onConfirm={() => void confirmDeleteMatch()}
      />

      <ConfirmModal
        open={Boolean(removeRoomTarget)}
        title="Remove Room Details"
        message={`Remove custom Room ID & Password for Match #${removeRoomTarget?.matchNumber || ''}? Players will no longer see these credentials.`}
        confirmLabel="Remove Room Details"
        tone="danger"
        busy={busy}
        onCancel={() => setRemoveRoomTarget(null)}
        onConfirm={() => void confirmRemoveRoom()}
      />
    </AdminLayout>
  );
}
