import {
  Award,
  BarChart3,
  Bell,
  Calculator,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  PlusCircle,
  QrCode,
  Settings,
  ShieldCheck,
  Swords,
  Trophy,
  UserCircle,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from './BrandMark';

const NAV_ITEMS = [
  { to: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/tournaments/new', label: 'Create Tournament', icon: PlusCircle },
  { to: '/admin/tournaments', label: 'Manage Tournaments', icon: Trophy },
  { to: '/admin/teams', label: 'Manage Teams', icon: Users },
  { to: '/admin/players', label: 'Manage Players', icon: UserCog },
  { to: '/admin/organizers', label: 'Organizers & Apps', icon: Award },
  { to: '/admin/registrations', label: 'Team Registrations', icon: ClipboardList },
  { to: '/admin/matches', label: 'Match Management', icon: Swords },
  { to: '/admin/results', label: 'Results & Scoring', icon: Calculator },
  { to: '/admin/leaderboard', label: 'Leaderboard', icon: BarChart3 },
  { to: '/admin/qr-payments', label: 'QR Payment Verification', icon: QrCode },
  { to: '/admin/payments', label: 'Payment History & Revenue', icon: CreditCard },
  { to: '/admin/prizes', label: 'Prizes & Winners', icon: ShieldCheck },
  { to: '/admin/announcements', label: 'Announcements', icon: Megaphone },
  { to: '/admin/notifications', label: 'Notifications', icon: Bell },
  { to: '/admin/reports', label: 'Reports & Analytics', icon: BarChart3 },
  { to: '/admin/settings', label: 'Website Settings', icon: Settings },
  { to: '/admin/profile', label: 'Admin Profile', icon: UserCircle },
];

export function AdminLayout({ title, children }: { title: string; children: ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { profile, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login');
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-[#F5F5F7] flex">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Admin Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-[#0D0D10] border-r border-[#27272F] flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-[#27272F] flex items-center justify-between shrink-0">
          <Link to="/admin/dashboard" className="flex items-center gap-2">
            <BrandMark size="sm" showWordmark={false} />
            <span className="font-display text-lg font-extrabold text-[#F5B82E] tracking-wide whitespace-nowrap">
              ADMIN PORTAL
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
              end={to === '/admin/tournaments' || to === '/admin/dashboard'}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#F5B82E]/12 text-[#F5B82E]'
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
          <Link
            to="/"
            className="block px-3 py-2 text-xs text-[#A1A1AA] hover:text-[#F5B82E] transition-colors"
          >
            View Public Site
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

      {/* Main Content */}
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
              Admin Console <span className="mx-1.5">/</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-[#F5F5F7] truncate">{title}</h1>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline text-xs text-[#A1A1AA] whitespace-nowrap">
              {profile?.email || 'Administrator'}
            </span>
            <Link
              to="/admin/tournaments/new"
              className="px-3.5 py-2 text-xs font-semibold bg-[#F5B82E] text-[#08080A] rounded-lg hover:bg-[#E0A21B] transition-colors whitespace-nowrap shrink-0"
            >
              New Tournament
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
