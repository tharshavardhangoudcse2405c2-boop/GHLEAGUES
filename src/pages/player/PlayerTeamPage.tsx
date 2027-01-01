import { collection, doc, getDocs, limit, query, setDoc, where } from 'firebase/firestore';
import { Send, Users } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { PlayerLayout } from '../../components/PlayerLayout';
import { useAuth } from '../../context/AuthContext';
import { OperationType, db, handleFirestoreError, makeSafeId } from '../../lib/firebase';
import type { RosterMember, Team, TeamInvitation } from '../../lib/types';

export function PlayerTeamPage() {
  const { user, profile, updateOwnProfile } = useAuth();
  const [team, setTeam] = useState<Team | null>(null);
  const [invites, setInvites] = useState<TeamInvitation[]>([]);
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [captainPhone, setCaptainPhone] = useState(profile?.phone || '');
  const [roster, setRoster] = useState<RosterMember[]>([
    { slot: 'Player 1', name: profile?.fullName || '', freeFireUid: profile?.freeFireUid || '' },
    { slot: 'Player 2', name: '', freeFireUid: '' },
    { slot: 'Player 3', name: '', freeFireUid: '' },
    { slot: 'Player 4', name: '', freeFireUid: '' },
    { slot: 'Substitute', name: '', freeFireUid: '', isSubstitute: true },
  ]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    if (!user) return;
    const tSnap = await getDocs(query(collection(db, 'teams'), where('captainUid', '==', user.uid), limit(5)));
    if (!tSnap.empty) {
      const existing = { id: tSnap.docs[0].id, ...tSnap.docs[0].data() } as Team;
      setTeam(existing);
      setName(existing.name);
      setTag(existing.tag || '');
      setCaptainPhone(existing.captainPhone || '');
      const padded: RosterMember[] = [
        existing.roster[0] || { slot: 'Player 1', name: '', freeFireUid: '' },
        existing.roster[1] || { slot: 'Player 2', name: '', freeFireUid: '' },
        existing.roster[2] || { slot: 'Player 3', name: '', freeFireUid: '' },
        existing.roster[3] || { slot: 'Player 4', name: '', freeFireUid: '' },
        existing.roster[4] || { slot: 'Substitute', name: '', freeFireUid: '', isSubstitute: true },
      ];
      setRoster(padded);
      const invSnap = await getDocs(
        query(collection(db, 'teamInvitations'), where('captainUid', '==', user.uid), limit(20)),
      );
      setInvites(invSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as TeamInvitation));
    }
  };

  useEffect(() => {
    void load();
  }, [user]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;
    setError('');
    setNotice('');

    const filled = roster.filter((m) => m.name.trim() && m.freeFireUid.trim());
    if (filled.length < 1) {
      setError('Enter at least Player 1 name and Free Fire UID.');
      return;
    }
    for (const m of filled) {
      if (!/^\d{5,16}$/.test(m.freeFireUid.trim())) {
        setError(`Invalid Free Fire UID for ${m.name}. Enter 5–16 digits.`);
        return;
      }
    }

    setSaving(true);
    const id = team?.id || makeSafeId('team');
    const now = new Date().toISOString();
    const payload = {
      teamCode: team?.teamCode || `GHL-${Math.floor(100 + Math.random() * 899)}`,
      name: name.trim().slice(0, 60),
      tag: (tag.trim() || name.trim().slice(0, 3)).toUpperCase().slice(0, 10),
      captainUid: user.uid,
      captainName: profile.fullName,
      captainEmail: profile.email,
      captainPhone: captainPhone.trim().slice(0, 24),
      roster: filled.slice(0, 5),
      memberUids: team?.memberUids || [user.uid],
      matchesPlayed: team?.matchesPlayed || 0,
      booyahs: team?.booyahs || 0,
      totalKills: team?.totalKills || 0,
      totalPoints: team?.totalPoints || 0,
      createdAt: team?.createdAt || now,
      updatedAt: now,
    };

    try {
      await setDoc(doc(db, 'teams', id), payload);
      await updateOwnProfile({ teamId: id });
      setNotice(team ? 'Squad updated successfully.' : `Squad "${payload.name}" registered with code ${payload.teamCode}.`);
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `teams/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !team || !inviteEmail.includes('@')) return;
    const id = makeSafeId('inv');
    await setDoc(doc(db, 'teamInvitations', id), {
      teamId: team.id,
      teamName: team.name,
      captainUid: user.uid,
      inviteeEmail: inviteEmail.trim().toLowerCase(),
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
    setInviteEmail('');
    setNotice(`Invitation sent to ${inviteEmail.trim()}.`);
    await load();
  };

  return (
    <PlayerLayout title="My Team">
      <div className="max-w-3xl space-y-6">
        {notice && <div className="p-3 rounded-lg bg-[#F5B82E]/15 text-[#FDE68A] text-sm">{notice}</div>}
        {error && <div className="p-3 rounded-lg bg-[#DC2626]/15 text-[#FCA5A5] text-sm">{error}</div>}

        <form onSubmit={handleSave} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-bold text-[#F5F5F7] inline-flex items-center gap-2">
              <Users className="w-5 h-5 text-[#F5B82E]" /> {team ? `Manage Squad · ${team.teamCode}` : 'Register Your Squad'}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs text-[#A1A1AA] mb-1">Team Name</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Shadow Hunters" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Tag (3–4 chars)</label>
              <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="SHD" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm uppercase" />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1">Captain Phone Number</label>
            <input value={captainPhone} onChange={(e) => setCaptainPhone(e.target.value)} placeholder="+91 98765 43210" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
          </div>

          <div className="space-y-3 pt-2 border-t border-[#1E1E25]">
            <div className="text-xs font-semibold text-[#F5B82E]">Squad Roster (4 Main Players + Optional Substitute)</div>
            {roster.map((member, idx) => (
              <div key={member.slot} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={member.name}
                  onChange={(e) =>
                    setRoster((prev) => prev.map((m, i) => (i === idx ? { ...m, name: e.target.value } : m)))
                  }
                  placeholder={`${member.slot} In-Game Name`}
                  className="px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
                />
                <input
                  value={member.freeFireUid}
                  onChange={(e) =>
                    setRoster((prev) => prev.map((m, i) => (i === idx ? { ...m, freeFireUid: e.target.value } : m)))
                  }
                  placeholder={`${member.slot} Free Fire UID`}
                  className="px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono"
                />
              </div>
            ))}
          </div>

          <button type="submit" disabled={saving} className="px-6 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] disabled:opacity-50">
            {saving ? 'Saving...' : team ? 'Update Squad Roster' : 'Create Squad'}
          </button>
        </form>

        {team && (
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">Invite Player</h3>
            <form onSubmit={handleInvite} className="flex flex-col sm:flex-row gap-3">
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@example.com"
                className="flex-1 px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
              />
              <button type="submit" className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#DC2626] text-white font-semibold text-sm rounded-lg">
                <Send className="w-4 h-4" /> Send Invite
              </button>
            </form>
            {invites.length > 0 && (
              <div className="divide-y divide-[#1E1E25] pt-2">
                {invites.map((inv) => (
                  <div key={inv.id} className="py-2.5 flex items-center justify-between text-xs">
                    <span className="text-[#D4D4D8]">{inv.inviteeEmail}</span>
                    <span className="text-[#F5B82E] capitalize">{inv.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </PlayerLayout>
  );
}
