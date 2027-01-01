import { UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../context/AuthContext';

export function PlayerRegisterPage() {
  const { user, authReady, registerPlayer, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [freeFireUid, setFreeFireUid] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (authReady && user) {
    return <Navigate to="/player/dashboard" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!accepted) {
      setError('Please accept the Terms & Conditions to register.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (!/^\d{6,16}$/.test(freeFireUid.trim())) {
      setError('Enter a valid numeric Free Fire UID (6–16 digits).');
      return;
    }
    setLoading(true);
    try {
      await registerPlayer({
        fullName,
        username,
        email,
        phone,
        password,
        freeFireUid: freeFireUid.trim(),
      });
      navigate('/player/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle('player');
      navigate('/player/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-up failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-[#F5F5F7] flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg">
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex justify-center mb-4">
            <BrandMark size="lg" />
          </Link>
          <h1 className="font-display text-4xl font-bold text-[#F5F5F7]">Create Player Account</h1>
          <p className="text-sm text-[#A1A1AA] mt-1">
            Register once to build your squad and join GH LEAGUES Free Fire tournaments.
          </p>
        </div>

        <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 sm:p-8 space-y-5">
          {error && <div className="p-3 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/30 text-[#FCA5A5] text-xs">{error}</div>}

          <button
            type="button"
            disabled={loading}
            onClick={handleGoogle}
            className="w-full py-3 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] transition-colors disabled:opacity-50"
          >
            Quick Register with Google
          </button>

          <div className="relative text-center text-xs text-[#71717A]">
            <span className="bg-[#111114] px-3 relative z-10">or complete player registration form</span>
            <div className="absolute inset-x-0 top-1/2 border-t border-[#27272F]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Full Name</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Rohan Verma"
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Username</label>
                <input
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="rohan_ff"
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Email Address</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="rohan@example.com"
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Phone Number</label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Free Fire UID</label>
              <input
                required
                value={freeFireUid}
                onChange={(e) => setFreeFireUid(e.target.value)}
                placeholder="1234567890"
                className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Password</label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 6 characters"
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Confirm Password</label>
                <input
                  required
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat password"
                  className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#A1A1AA] cursor-pointer">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
                className="mt-0.5 accent-[#F5B82E]"
              />
              <span>I accept the GH LEAGUES Tournament Rules, Terms & Conditions, and Privacy Policy.</span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#DC2626] text-white font-semibold text-sm rounded-lg hover:bg-[#B91C1C] disabled:opacity-50"
            >
              <UserPlus className="w-4 h-4" /> {loading ? 'Creating account...' : 'Register Player Account'}
            </button>
          </form>

          <div className="text-center pt-2 border-t border-[#1E1E25] text-xs text-[#A1A1AA]">
            Already registered?{' '}
            <Link to="/login" className="text-[#F5B82E] font-semibold hover:underline">
              Player Login
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
