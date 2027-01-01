import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, setDoc } from 'firebase/firestore';
import { Bell, Download, Megaphone, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../context/AuthContext';
import { logAdminAction } from '../../lib/adminAudit';
import { db, makeSafeId } from '../../lib/firebase';
import { DEFAULT_SCORING_RULES, exportRowsToCSV, exportRowsToExcel, exportTableToPDF, formatDate, formatINR } from '../../lib/scoring';
import type { Announcement, ContactMessage, Payment, Profile, Team, Tournament, WebsiteSettings } from '../../lib/types';

export function AdminCommsAndSettingsPage({
  section,
}: {
  section: 'announcements' | 'notifications' | 'reports' | 'settings' | 'profile';
}) {
  const { user, profile, updateOwnProfile } = useAuth();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [players, setPlayers] = useState<Profile[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [notice, setNotice] = useState('');

  // Announcement state
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annCat, setAnnCat] = useState<Announcement['category']>('Tournament');

  // Notification state
  const [recipientUid, setRecipientUid] = useState('');
  const [ntfTitle, setNtfTitle] = useState('');
  const [ntfMsg, setNtfMsg] = useState('');

  // Settings state
  const [settings, setSettings] = useState<WebsiteSettings>({
    siteName: 'GH LEAGUES',
    tagline: 'PLAY HARD. WIN BIG. RULE THE BATTLE.',
    supportEmail: 'support@ghleagues.com',
    instagramLink: '',
    youtubeLink: '',
    whatsappLink: '',
    discordLink: '',
    defaultScoring: DEFAULT_SCORING_RULES,
    updatedAt: new Date().toISOString(),
  });

  // Profile state
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phone, setPhone] = useState(profile?.phone || '');

  const load = async () => {
    if (section === 'announcements') {
      const snap = await getDocs(query(collection(db, 'announcements'), limit(40)));
      setAnnouncements(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Announcement));
    } else if (section === 'notifications') {
      const [pSnap, mSnap] = await Promise.all([
        getDocs(query(collection(db, 'profiles'), limit(100))),
        getDocs(query(collection(db, 'contactMessages'), limit(50))),
      ]);
      const pList = pSnap.docs.map((d) => d.data() as Profile);
      setPlayers(pList);
      if (!recipientUid && pList.length) setRecipientUid(pList[0].uid);
      setMessages(mSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as ContactMessage));
    } else if (section === 'reports') {
      const [tSnap, tmSnap, pSnap, paySnap] = await Promise.all([
        getDocs(query(collection(db, 'tournaments'), limit(50))),
        getDocs(query(collection(db, 'teams'), limit(100))),
        getDocs(query(collection(db, 'profiles'), limit(100))),
        getDocs(query(collection(db, 'payments'), limit(200))),
      ]);
      setTournaments(tSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament));
      setTeams(tmSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team));
      setPlayers(pSnap.docs.map((d) => d.data() as Profile));
      setPayments(paySnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Payment));
    } else if (section === 'settings') {
      const snap = await getDoc(doc(db, 'settings', 'global'));
      if (snap.exists()) setSettings(snap.data() as WebsiteSettings);
    }
  };

  useEffect(() => {
    void load();
  }, [section]);

  const handlePublishAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const id = makeSafeId('ann');
    await setDoc(doc(db, 'announcements', id), {
      title: annTitle.trim(),
      body: annBody.trim(),
      category: annCat,
      createdBy: user.uid,
      createdAt: new Date().toISOString(),
    });
    await logAdminAction('PUBLISH_ANNOUNCEMENT', 'announcement', `Published "${annTitle}"`, id);
    setAnnTitle('');
    setAnnBody('');
    setNotice('Announcement published.');
    await load();
  };

  const handleSendNotification = async (e: FormEvent) => {
    e.preventDefault();
    if (!recipientUid) return;
    const id = makeSafeId('ntf');
    await setDoc(doc(db, 'notifications', id), {
      recipientUid,
      title: ntfTitle.trim(),
      message: ntfMsg.trim(),
      category: 'Admin',
      read: false,
      createdAt: new Date().toISOString(),
    });
    setNtfTitle('');
    setNtfMsg('');
    setNotice('Notification delivered.');
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    await setDoc(doc(db, 'settings', 'global'), {
      ...settings,
      updatedAt: new Date().toISOString(),
    });
    await logAdminAction('UPDATE_SETTINGS', 'settings', 'Updated global GH LEAGUES website settings');
    setNotice('Website settings saved.');
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    await updateOwnProfile({ fullName, phone });
    setNotice('Admin profile updated.');
  };

  const titles = {
    announcements: 'Announcements',
    notifications: 'Notifications & Support Inbox',
    reports: 'Reports & Analytics',
    settings: 'Website Settings',
    profile: 'Admin Profile',
  };

  return (
    <AdminLayout title={titles[section]}>
      <div className="space-y-6">
        {notice && <div className="p-3 rounded-lg bg-[#F5B82E]/15 border border-[#F5B82E]/30 text-sm text-[#FDE68A]">{notice}</div>}

        {section === 'announcements' && (
          <>
            <form onSubmit={handlePublishAnnouncement} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <input required value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="Announcement title" className="md:col-span-2 px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
                <select value={annCat} onChange={(e) => setAnnCat(e.target.value as Announcement['category'])} className="px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
                  <option value="Tournament">Tournament</option>
                  <option value="Schedule">Schedule</option>
                  <option value="Results">Results</option>
                  <option value="Winners">Winners</option>
                  <option value="Prize">Prize</option>
                  <option value="General">General</option>
                </select>
              </div>
              <textarea required rows={3} value={annBody} onChange={(e) => setAnnBody(e.target.value)} placeholder="Announcement details..." className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
              <button type="submit" className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg">
                <Megaphone className="w-4 h-4" /> Publish Announcement
              </button>
            </form>

            <div className="bg-[#111114] border border-[#27272F] rounded-xl divide-y divide-[#1E1E25]">
              {announcements.length === 0 ? (
                <p className="p-8 text-center text-sm text-[#71717A]">No announcements published.</p>
              ) : (
                announcements.map((a) => (
                  <div key={a.id} className="p-5 flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs text-[#F5B82E] mb-1">{a.category} · {formatDate(a.createdAt)}</div>
                      <h3 className="font-semibold text-[#F5F5F7]">{a.title}</h3>
                      <p className="text-sm text-[#A1A1AA] mt-1">{a.body}</p>
                    </div>
                    <button type="button" onClick={async () => { await deleteDoc(doc(db, 'announcements', a.id)); await load(); }} className="p-1.5 text-[#71717A] hover:text-[#EF4444]">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {section === 'notifications' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSendNotification} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
              <h2 className="font-display text-2xl font-bold">Send In-App Notification</h2>
              <select value={recipientUid} onChange={(e) => setRecipientUid(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
                {players.map((p) => <option key={p.uid} value={p.uid}>{p.fullName} ({p.email})</option>)}
              </select>
              <input required value={ntfTitle} onChange={(e) => setNtfTitle(e.target.value)} placeholder="Notification title" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
              <textarea required rows={3} value={ntfMsg} onChange={(e) => setNtfMsg(e.target.value)} placeholder="Message content..." className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
              <button type="submit" className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg">
                <Bell className="w-4 h-4" /> Send Notification
              </button>
            </form>

            <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
              <h2 className="font-display text-2xl font-bold mb-4">Contact & Support Inbox</h2>
              <div className="divide-y divide-[#1E1E25]">
                {messages.length === 0 ? (
                  <p className="py-6 text-sm text-[#71717A]">No support tickets yet.</p>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className="py-3 text-sm">
                      <div className="font-semibold text-[#F5F5F7]">{m.subject}</div>
                      <div className="text-xs text-[#F5B82E]">{m.name} · {m.email} · {formatDate(m.createdAt)}</div>
                      <p className="text-xs text-[#A1A1AA] mt-1">{m.message}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {section === 'reports' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
              <h2 className="font-display text-2xl font-bold">Tournament Summary Report</h2>
              <p className="text-sm text-[#A1A1AA]">Export {tournaments.length} tournaments, entry fees, prize pools, and slot counts.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => exportRowsToCSV('gh-tournaments.csv', tournaments.map((t) => ({ Name: t.name, Status: t.status, EntryFee: t.entryFee, PrizePool: t.prizePool, Registered: t.registeredCount || 0, MaxTeams: t.maxTeams })))} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#17171C] border border-[#27272F] rounded-lg"><Download className="w-3.5 h-3.5" /> CSV</button>
                <button type="button" onClick={() => exportRowsToExcel('gh-tournaments.xlsx', 'Tournaments', tournaments.map((t) => ({ Name: t.name, Status: t.status, EntryFee: t.entryFee, PrizePool: t.prizePool, Registered: t.registeredCount || 0, MaxTeams: t.maxTeams })))} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#17171C] border border-[#27272F] rounded-lg"><Download className="w-3.5 h-3.5" /> Excel</button>
                <button type="button" onClick={() => exportTableToPDF('gh-tournaments.pdf', 'Tournaments Report', ['Name', 'Status', 'Entry', 'Prize', 'Slots'], tournaments.map((t) => [t.name, t.status, formatINR(t.entryFee), formatINR(t.prizePool), `${t.registeredCount || 0}/${t.maxTeams}`]))} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#F5B82E] text-[#08080A] font-semibold rounded-lg"><Download className="w-3.5 h-3.5" /> PDF</button>
              </div>
            </div>

            <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
              <h2 className="font-display text-2xl font-bold">Teams & Kill Statistics Report</h2>
              <p className="text-sm text-[#A1A1AA]">Export {teams.length} squads, {players.length} players, and {payments.length} payment records.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => exportRowsToCSV('gh-teams.csv', teams.map((t) => ({ Code: t.teamCode, Name: t.name, Captain: t.captainName, Kills: t.totalKills || 0, Booyahs: t.booyahs || 0, Points: t.totalPoints || 0 })))} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#17171C] border border-[#27272F] rounded-lg"><Download className="w-3.5 h-3.5" /> CSV</button>
                <button type="button" onClick={() => exportRowsToExcel('gh-teams.xlsx', 'Teams', teams.map((t) => ({ Code: t.teamCode, Name: t.name, Captain: t.captainName, Kills: t.totalKills || 0, Booyahs: t.booyahs || 0, Points: t.totalPoints || 0 })))} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#17171C] border border-[#27272F] rounded-lg"><Download className="w-3.5 h-3.5" /> Excel</button>
                <button type="button" onClick={() => exportTableToPDF('gh-teams.pdf', 'Teams & Statistics Report', ['Code', 'Team', 'Captain', 'Kills', 'Booyahs', 'Pts'], teams.map((t) => [t.teamCode, t.name, t.captainName, t.totalKills || 0, t.booyahs || 0, t.totalPoints || 0]))} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#F5B82E] text-[#08080A] font-semibold rounded-lg"><Download className="w-3.5 h-3.5" /> PDF</button>
              </div>
            </div>
          </div>
        )}

        {section === 'settings' && (
          <form onSubmit={handleSaveSettings} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 max-w-2xl space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Site Name</label>
                <input value={settings.siteName} onChange={(e) => setSettings({ ...settings, siteName: e.target.value })} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Support Email</label>
                <input value={settings.supportEmail || ''} onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Main Tagline</label>
              <input value={settings.tagline} onChange={(e) => setSettings({ ...settings, tagline: e.target.value })} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Default Kill Points</label>
                <input type="number" min={0} value={settings.defaultScoring.killPointsPerKill} onChange={(e) => setSettings({ ...settings, defaultScoring: { ...settings.defaultScoring, killPointsPerKill: Number(e.target.value) } })} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Default Booyah Bonus</label>
                <input type="number" min={0} value={settings.defaultScoring.booyahBonus} onChange={(e) => setSettings({ ...settings, defaultScoring: { ...settings.defaultScoring, booyahBonus: Number(e.target.value) } })} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
              </div>
            </div>
            <button type="submit" className="px-6 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg">
              Save Website Settings
            </button>
          </form>
        )}

        {section === 'profile' && (
          <form onSubmit={handleSaveProfile} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 max-w-xl space-y-4">
            <div className="text-xs text-[#F5B82E] font-mono">{profile?.email} · Role: Administrator</div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Full Name</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <button type="submit" className="px-6 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg">
              Update Admin Profile
            </button>
          </form>
        )}
      </div>
    </AdminLayout>
  );
}
