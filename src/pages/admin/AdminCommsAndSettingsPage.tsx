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
  Bell,
  Check,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Megaphone,
  Pencil,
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
  DEFAULT_SCORING_RULES,
  exportRowsToCSV,
  exportRowsToExcel,
  exportTableToPDF,
  formatDate,
  formatINR,
} from '../../lib/scoring';
import type {
  Announcement,
  ContactMessage,
  NotificationItem,
  Payment,
  Profile,
  Team,
  Tournament,
  WebsiteSettings,
} from '../../lib/types';

export function AdminCommsAndSettingsPage({
  section,
}: {
  section: 'announcements' | 'notifications' | 'reports' | 'settings' | 'profile';
}) {
  const { user, profile, updateOwnProfile } = useAuth();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [players, setPlayers] = useState<Profile[]>([]);
  const [adminAlerts, setAdminAlerts] = useState<NotificationItem[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Announcement state
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annCat, setAnnCat] = useState<Announcement['category']>('Tournament');
  const [editingAnn, setEditingAnn] = useState<Announcement | null>(null);
  const [deleteAnnTarget, setDeleteAnnTarget] = useState<Announcement | null>(null);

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
    setError('');
    try {
      if (section === 'announcements') {
        const snap = await getDocs(query(collection(db, 'announcements'), limit(60)));
        setAnnouncements(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as Announcement)
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
        );
      } else if (section === 'notifications') {
        const [pSnap, mSnap, aSnap] = await Promise.all([
          getDocs(query(collection(db, 'profiles'), limit(100))),
          getDocs(query(collection(db, 'contactMessages'), limit(50))),
          getDocs(
            query(
              collection(db, 'notifications'),
              where('recipientUid', '==', 'admin'),
              limit(80),
            ),
          ),
        ]);
        const pList = pSnap.docs.map((d) => d.data() as Profile);
        setPlayers(pList);
        if (!recipientUid && pList.length) setRecipientUid(pList[0].uid);
        setMessages(mSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as ContactMessage));
        setAdminAlerts(
          aSnap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as NotificationItem)
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
        );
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load records.');
    }
  };

  useEffect(() => {
    void load();
  }, [section]);

  const handleSaveAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');
    setNotice('');
    const now = new Date().toISOString();
    try {
      if (editingAnn) {
        await updateDoc(doc(db, 'announcements', editingAnn.id), {
          title: annTitle.trim().slice(0, 120),
          body: annBody.trim().slice(0, 2000),
          category: annCat,
          updatedAt: now,
        });
        await logAdminAction('UPDATE_ANNOUNCEMENT', 'announcement', `Updated "${annTitle}"`, editingAnn.id);
        setNotice('Announcement updated.');
        setEditingAnn(null);
      } else {
        const id = makeSafeId('ann');
        await setDoc(doc(db, 'announcements', id), {
          title: annTitle.trim().slice(0, 120),
          body: annBody.trim().slice(0, 2000),
          category: annCat,
          published: true,
          createdBy: user.uid,
          createdAt: now,
          updatedAt: now,
        });
        await logAdminAction('PUBLISH_ANNOUNCEMENT', 'announcement', `Published "${annTitle}"`, id);
        setNotice('Announcement published.');
      }
      setAnnTitle('');
      setAnnBody('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save announcement.');
    }
  };

  const toggleAnnouncementPublish = async (a: Announcement) => {
    setError('');
    try {
      const nextPub = a.published === false ? true : false;
      await updateDoc(doc(db, 'announcements', a.id), {
        published: nextPub,
        updatedAt: new Date().toISOString(),
      });
      await logAdminAction(
        nextPub ? 'PUBLISH_ANNOUNCEMENT' : 'UNPUBLISH_ANNOUNCEMENT',
        'announcement',
        `${nextPub ? 'Published' : 'Unpublished'} "${a.title}"`,
        a.id,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update announcement.');
    }
  };

  const confirmDeleteAnnouncement = async () => {
    if (!deleteAnnTarget) return;
    setBusy(true);
    setError('');
    try {
      await deleteDoc(doc(db, 'announcements', deleteAnnTarget.id));
      await logAdminAction('DELETE_ANNOUNCEMENT', 'announcement', `Deleted "${deleteAnnTarget.title}"`, deleteAnnTarget.id);
      setNotice(`Deleted announcement "${deleteAnnTarget.title}".`);
      setDeleteAnnTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete announcement.');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkAlertRead = async (alert: NotificationItem) => {
    try {
      await updateDoc(doc(db, 'notifications', alert.id), { read: true });
      setAdminAlerts((prev) => prev.map((a) => (a.id === alert.id ? { ...a, read: true } : a)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark alert as read.');
    }
  };

  const handleSendNotification = async (e: FormEvent) => {
    e.preventDefault();
    if (!recipientUid) return;
    setError('');
    try {
      const id = makeSafeId('ntf');
      await setDoc(doc(db, 'notifications', id), {
        recipientUid,
        title: ntfTitle.trim().slice(0, 120),
        message: ntfMsg.trim().slice(0, 1000),
        category: 'Admin',
        read: false,
        createdAt: new Date().toISOString(),
      });
      setNtfTitle('');
      setNtfMsg('');
      setNotice('Notification delivered.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send notification.');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await setDoc(doc(db, 'settings', 'global'), {
        ...settings,
        updatedAt: new Date().toISOString(),
      });
      await logAdminAction('UPDATE_SETTINGS', 'settings', 'Updated global GH LEAGUES website settings');
      setNotice('Website settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await updateOwnProfile({ fullName, phone });
      setNotice('Admin profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
    }
  };

  const titles = {
    announcements: 'Announcements',
    notifications: 'Admin Alerts & Support Inbox',
    reports: 'Reports & Analytics',
    settings: 'Website Settings',
    profile: 'Admin Profile',
  };

  return (
    <AdminLayout title={titles[section]}>
      <div className="space-y-6">
        {notice && (
          <div className="p-3.5 rounded-xl bg-[#16A34A]/15 border border-[#16A34A]/35 text-sm text-[#86EFAC] flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}</span>
            <button type="button" onClick={() => setNotice('')} className="p-1 opacity-75 hover:opacity-100"><X className="w-4 h-4" /></button>
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-sm text-[#FCA5A5] flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" /> {error}</span>
            <button type="button" onClick={() => setError('')} className="p-1 opacity-75 hover:opacity-100"><X className="w-4 h-4" /></button>
          </div>
        )}

        {section === 'announcements' && (
          <>
            <form onSubmit={handleSaveAnnouncement} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold text-[#F5F5F7]">
                  {editingAnn ? 'Edit Announcement' : 'New Announcement'}
                </h2>
                {editingAnn && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingAnn(null);
                      setAnnTitle('');
                      setAnnBody('');
                    }}
                    className="text-xs text-[#A1A1AA] hover:text-white"
                  >
                    Cancel edit
                  </button>
                )}
              </div>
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
                <Megaphone className="w-4 h-4" /> {editingAnn ? 'Save Changes' : 'Publish Announcement'}
              </button>
            </form>

            <div className="bg-[#111114] border border-[#27272F] rounded-xl divide-y divide-[#1E1E25]">
              {announcements.length === 0 ? (
                <p className="p-8 text-center text-sm text-[#71717A]">No announcements published.</p>
              ) : (
                announcements.map((a) => (
                  <div key={a.id} className="p-5 flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs text-[#F5B82E] mb-1">
                        {a.category} · {formatDate(a.createdAt)} ·{' '}
                        <span className={a.published === false ? 'text-[#71717A]' : 'text-[#4ADE80]'}>
                          {a.published === false ? 'Unpublished' : 'Published'}
                        </span>
                      </div>
                      <h3 className="font-semibold text-[#F5F5F7]">{a.title}</h3>
                      <p className="text-sm text-[#A1A1AA] mt-1">{a.body}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void toggleAnnouncementPublish(a)}
                        title={a.published === false ? 'Publish' : 'Unpublish'}
                        className="p-1.5 text-[#71717A] hover:text-[#4ADE80]"
                      >
                        {a.published === false ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAnn(a);
                          setAnnTitle(a.title);
                          setAnnBody(a.body);
                          setAnnCat(a.category);
                        }}
                        title="Edit announcement"
                        className="p-1.5 text-[#71717A] hover:text-[#F5B82E]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteAnnTarget(a)}
                        title="Delete announcement"
                        className="p-1.5 text-[#71717A] hover:text-[#EF4444]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {section === 'notifications' && (
          <div className="space-y-6">
            {/* Admin Alerts Inbox */}
            <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">
                  Admin Alerts Inbox ({adminAlerts.filter((a) => !a.read).length} unread)
                </h2>
              </div>
              <div className="divide-y divide-[#1E1E25]">
                {adminAlerts.length === 0 ? (
                  <p className="py-6 text-sm text-[#71717A]">
                    No automated alerts yet (duplicate UTR attempts, OCR mismatches, manual reviews, and tournament proposals appear here).
                  </p>
                ) : (
                  adminAlerts.map((a) => (
                    <div
                      key={a.id}
                      className={`py-3.5 flex items-start justify-between gap-4 ${
                        !a.read ? 'bg-[#F5B82E]/[0.04] -mx-3 px-3 rounded-lg' : ''
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="text-xs text-[#F5B82E] font-semibold">
                          {a.category || 'Alert'} · {formatDate(a.createdAt)}
                        </div>
                        <div className="font-semibold text-sm text-[#F5F5F7]">{a.title}</div>
                        <p className="text-xs text-[#A1A1AA]">{a.message}</p>
                      </div>
                      {!a.read && (
                        <button
                          type="button"
                          onClick={() => void handleMarkAlertRead(a)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#27272F] rounded hover:border-[#F5B82E] text-[#D4D4D8] shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" /> Read
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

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
                <h2 className="font-display text-2xl font-bold mb-4">Contact &amp; Support Inbox</h2>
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
              <h2 className="font-display text-2xl font-bold">Teams &amp; Kill Statistics Report</h2>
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

      <ConfirmModal
        open={Boolean(deleteAnnTarget)}
        title="Delete Announcement"
        message={`Permanently delete "${deleteAnnTarget?.title || ''}"?`}
        confirmLabel="Delete Announcement"
        tone="danger"
        busy={busy}
        onCancel={() => setDeleteAnnTarget(null)}
        onConfirm={() => void confirmDeleteAnnouncement()}
      />
    </AdminLayout>
  );
}
