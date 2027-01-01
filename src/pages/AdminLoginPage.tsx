import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../context/AuthContext';

export function AdminLoginPage() {
  const { user, isAdmin, authReady, signInWithEmail, signInWithGoogle, resetPassword } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  if (authReady && user && isAdmin) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await signInWithEmail(email, password);
      if (!res.isAdmin) {
        setError('Access denied. This account does not have administrator privileges.');
        return;
      }
      navigate('/admin/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setInfo('');
    setLoading(true);
    try {
      await signInWithGoogle('admin');
      navigate('/admin/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async () => {
    setError('');
    if (!email.trim()) {
      setError('Enter your administrator email address above to receive a reset link.');
      return;
    }
    try {
      await resetPassword(email);
      setInfo('Password reset email sent if an account exists for this address.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email.');
    }
  };

  return (
    <div className="min-h-screen bg-[#060608] text-[#F5F5F7] flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex justify-center mb-4">
            <BrandMark size="lg" />
          </Link>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F5B82E] mb-2">
            <ShieldCheck className="w-4 h-4" /> Authorized Personnel Only
          </div>
          <h1 className="font-display text-4xl font-bold text-[#F5F5F7]">Admin Portal Login</h1>
          <p className="text-sm text-[#A1A1AA] mt-1">
            Restricted tournament control console. Public registration is disabled.
          </p>
        </div>

        <div className="bg-[#111114] border border-[#F5B82E]/25 rounded-xl p-6 sm:p-8 space-y-5">
          {error && <div className="p-3 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/30 text-[#FCA5A5] text-xs">{error}</div>}
          {info && <div className="p-3 rounded-lg bg-[#F5B82E]/15 border border-[#F5B82E]/30 text-[#FDE68A] text-xs">{info}</div>}

          <button
            type="button"
            disabled={loading}
            onClick={handleGoogle}
            className="w-full py-3 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] transition-colors disabled:opacity-50"
          >
            Continue with Authorized Google Account
          </button>

          <div className="relative text-center text-xs text-[#71717A]">
            <span className="bg-[#111114] px-3 relative z-10">or sign in with email</span>
            <div className="absolute inset-x-0 top-1/2 border-t border-[#27272F]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Admin Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@ghleagues.com"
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
                  placeholder="Enter admin password"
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
              <button
                type="button"
                onClick={handleForgot}
                className="text-xs text-[#F5B82E] hover:underline"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#1C1C22] border border-[#3F3F46] text-[#F5F5F7] font-semibold text-sm rounded-lg hover:border-[#F5B82E] transition-colors disabled:opacity-50"
            >
              <Lock className="w-4 h-4" /> {loading ? 'Verifying...' : 'Secure Admin Login'}
            </button>
          </form>
        </div>

        <div className="text-center mt-6 text-xs text-[#71717A] space-x-4">
          <Link to="/" className="hover:text-[#F5F5F7]">Return to website</Link>
          <span>·</span>
          <Link to="/login" className="hover:text-[#F5B82E]">Player Login</Link>
        </div>
      </div>
    </div>
  );
}
