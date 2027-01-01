import { ShieldAlert } from 'lucide-react';
import { type ReactNode } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-[#08080A] flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-[#27272F] border-t-[#F5B82E] rounded-full animate-spin" />
    </div>
  );
}

export function RequirePlayer({ children }: { children: ReactNode }) {
  const { user, authReady } = useAuth();
  if (!authReady) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { user, isAdmin, authReady } = useAuth();
  if (!authReady) return <LoadingScreen />;
  if (!user) return <Navigate to="/admin/login" replace />;
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#08080A] text-[#F5F5F7] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#111114] border border-[#27272F] rounded-xl p-8 text-center">
          <div className="w-12 h-12 mx-auto rounded-lg bg-[#DC2626]/15 flex items-center justify-center mb-4">
            <ShieldAlert className="w-6 h-6 text-[#EF4444]" />
          </div>
          <h1 className="font-display text-3xl font-bold text-[#F5F5F7] mb-2">Access Denied</h1>
          <p className="text-sm text-[#A1A1AA] mb-6 leading-relaxed">
            Your account does not have administrator permissions for the GH LEAGUES Admin Portal.
          </p>
          <div className="flex items-center justify-center gap-3">
            <Link
              to="/player/dashboard"
              className="px-4 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] transition-colors"
            >
              Go to Player Portal
            </Link>
            <Link
              to="/"
              className="px-4 py-2.5 border border-[#27272F] text-[#F5F5F7] text-sm rounded-lg hover:bg-[#17171C] transition-colors"
            >
              Home
            </Link>
          </div>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
