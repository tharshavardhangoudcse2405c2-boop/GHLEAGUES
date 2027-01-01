import { useState, type FormEvent } from 'react';
import { PlayerLayout } from '../../components/PlayerLayout';
import { useAuth } from '../../context/AuthContext';

export function PlayerProfilePage() {
  const { profile, updateOwnProfile, changePassword } = useAuth();
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [freeFireUid, setFreeFireUid] = useState(profile?.freeFireUid || '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl || '');
  const [newPass, setNewPass] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    try {
      await updateOwnProfile({ fullName, username, phone, freeFireUid, avatarUrl });
      setNotice('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    }
  };

  const handlePassword = async (e: FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    if (newPass.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    try {
      await changePassword(newPass);
      setNewPass('');
      setNotice('Password changed successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change password.');
    }
  };

  return (
    <PlayerLayout title="My Profile">
      <div className="max-w-2xl space-y-6">
        {notice && <div className="p-3 rounded-lg bg-[#F5B82E]/15 text-[#FDE68A] text-sm">{notice}</div>}
        {error && <div className="p-3 rounded-lg bg-[#DC2626]/15 text-[#FCA5A5] text-sm">{error}</div>}

        <form onSubmit={handleSave} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
          <div className="text-xs text-[#A1A1AA]">Email (locked): <span className="text-[#F5F5F7]">{profile?.email}</span></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Full Name</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Username</label>
              <input value={username} onChange={(e) => setUsername(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Phone Number</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Free Fire UID</label>
              <input value={freeFireUid} onChange={(e) => setFreeFireUid(e.target.value)} placeholder="1234567890" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1">Profile Picture URL (optional)</label>
            <input value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://..." className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
          </div>
          <button type="submit" className="px-6 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B]">
            Save Profile
          </button>
        </form>

        <form onSubmit={handlePassword} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
          <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">Change Password</h2>
          <input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} placeholder="New password (min. 6 characters)" className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
          <button type="submit" className="px-5 py-2.5 bg-[#17171C] border border-[#27272F] rounded-lg text-sm font-medium hover:border-[#F5B82E]">
            Update Password
          </button>
        </form>
      </div>
    </PlayerLayout>
  );
}
