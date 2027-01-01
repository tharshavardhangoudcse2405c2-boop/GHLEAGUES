import { Eye, EyeOff, LogIn } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../context/AuthContext';

export function PlayerLoginPage() {
  const { user, role, authReady, signInWithEmail, signInWithGoogle, resetPassword } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const dashboardForRole = (r: 'super_admin' | 'organizer' | 'player') =>
    r === 'super_admin' ? '/admin/dashboard' : r === 'organizer' ? '/organizer/dashboard' : '/player/dashboard';

  if (authReady && user) {
    return <Navigate to={dashboardForRole(role)} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await signInWithEmail(email, password);
      navigate(dashboardForRole(res.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await signInWithGoogle('player');
      navigate(dashboardForRole(res.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async () => {
    setError('');
    if (!email.trim()) {
      setError('Enter your email address first to reset your password.');
      return;
    }
    try {
      await resetPassword(email);
      setInfo('If an account exists for that email, a reset link has been sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset link.');
    }
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-[#F5F5F7] flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex justify-center mb-4">
            <BrandMark size="lg" />
          </Link>
          <h1 className="font-display text-4xl font-bold text-[#F5F5F7]">Player Login</h1>
          <p className="text-sm text-[#A1A1AA] mt-1">
            Access your squad, match schedule, room details, and payment receipts.
          </p>
        </div>

        <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 sm:p-8 space-y-5">
          {error && <div className="p-3 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/30 text-[#FCA5A5] text-xs">{error}</div>}
          {info && <div className="p-3 rounded-lg bg-[#F5B82E]/15 border border-[#F5B82E]/30 text-[#FDE68A] text-xs">{info}</div>}

          <button
            type="button"
            disabled={loading}
            onClick={handleGoogle}
            className="w-full py-3 bg-[#DC2626] text-white font-semibold text-sm rounded-lg hover:bg-[#B91C1C] transition-colors disabled:opacity-50"
          >
            Continue with Google
          </button>

          <div className="relative text-center text-xs text-[#71717A]">
            <span className="bg-[#111114] px-3 relative z-10">or sign in with email</span>
            <div className="absolute inset-x-0 top-1/2 border-t border-[#27272F]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="player@example.com"
                className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Password</label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 pr-10 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#F5F5F7]"
                  aria-label="Toggle password visibility"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex justify-end">
              <button type="button" onClick={handleForgot} className="text-xs text-[#F5B82E] hover:underline">
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#1C1C22] border border-[#3F3F46] text-[#F5F5F7] font-semibold text-sm rounded-lg hover:border-[#F5B82E] disabled:opacity-50"
            >
              <LogIn className="w-4 h-4" /> {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="text-center pt-2 border-t border-[#1E1E25] text-xs text-[#A1A1AA]">
            New to GH LEAGUES?{' '}
            <Link to="/register" className="text-[#F5B82E] font-semibold hover:underline">
              Create Player Account
            </Link>
          </div>
        </div>

        <div className="text-center mt-6 text-xs text-[#71717A] space-x-4">
          <Link to="/" className="hover:text-[#F5F5F7]">Home</Link>
          <span>·</span>
          <Link to="/admin/login" className="hover:text-[#F5B82E]">Admin Portal</Link>
        </div>
      </div>
    </div>
  );
}
