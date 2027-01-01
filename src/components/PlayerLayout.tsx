import {
  BarChart3,
  Bell,
  BellRing,
  Calendar,
  CreditCard,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  PlusSquare,
  Trophy,
  Upload,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from './BrandMark';

const NAV_ITEMS = [
  { to: '/player/dashboard', label: 'My Dashboard', icon: LayoutDashboard },
  { to: '/player/profile', label: 'My Profile', icon: UserCircle },
  { to: '/player/team', label: 'My Team', icon: Users },
  { to: '/player/tournaments', label: 'Join Tournament', icon: PlusCircle },
  { to: '/player/become-organizer', label: 'Become Organizer', icon: PlusSquare },
  { to: '/player/my-tournaments', label: 'My Tournaments', icon: Trophy },
  { to: '/player/matches', label: 'Match Schedule', icon: Calendar },
  { to: '/player/room-details', label: 'Room Details', icon: KeyRound },
  { to: '/player/reminders', label: 'My Match Reminders', icon: BellRing },
  { to: '/player/results', label: 'Match Results', icon: Trophy },
  { to: '/player/leaderboard', label: 'Leaderboard', icon: BarChart3 },
  { to: '/player/stats', label: 'My Statistics', icon: BarChart3 },
  { to: '/player/payment-upload', label: 'Payment Screenshot Upload', icon: Upload },
  { to: '/player/payments', label: 'Payment History', icon: CreditCard },
  { to: '/player/notifications', label: 'Notifications', icon: Bell },
  { to: '/player/support', label: 'Support', icon: HelpCircle },
];

export function PlayerLayout({ title, children }: { title: string; children: ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { profile, isOrganizer, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-[#F5F5F7] flex">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-[#0E0E12] border-r border-[#27272F] flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-[#27272F] flex items-center justify-between shrink-0">
          <Link to="/player/dashboard" className="flex items-center gap-2">
            <BrandMark size="sm" showWordmark={false} />
            <span className="font-display text-lg font-extrabold text-[#F5F5F7] tracking-wide whitespace-nowrap">
              PLAYER HUB
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-[#A1A1AA] hover:text-white"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/player/dashboard'}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#DC2626]/15 text-[#F5F5F7]'
                    : 'text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-[#17171C]'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-[#27272F] space-y-2">
          {isOrganizer && (
            <Link
              to="/organizer/dashboard"
              className="block px-3 py-2 rounded-lg bg-[#F5B82E]/10 border border-[#F5B82E]/30 text-xs font-semibold text-[#F5B82E] hover:bg-[#F5B82E]/20 transition-colors"
            >
              Organizer Portal →
            </Link>
          )}
          <Link
            to="/"
            className="block px-3 py-2 text-xs text-[#A1A1AA] hover:text-[#F5B82E] transition-colors"
          >
            Public Website
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-[#EF4444] hover:bg-[#DC2626]/10 transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-[#08080A]/95 backdrop-blur-md border-b border-[#27272F] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#F5F5F7] hover:bg-[#17171C]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-[#71717A] hidden sm:block whitespace-nowrap">
              Player Portal <span className="mx-1.5">/</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-[#F5F5F7] truncate">{title}</h1>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline text-xs text-[#A1A1AA] whitespace-nowrap">
              {profile?.username || 'Player'}
              {profile?.freeFireUid ? ` · UID ${profile.freeFireUid}` : ''}
            </span>
            <Link
              to="/player/tournaments"
              className="px-3.5 py-2 text-xs font-semibold bg-[#DC2626] text-white rounded-lg hover:bg-[#B91C1C] transition-colors whitespace-nowrap shrink-0"
            >
              Join Tournament
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
