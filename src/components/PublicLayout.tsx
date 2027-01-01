import { Menu, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from './BrandMark';

export function PublicLayout({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, isAdmin } = useAuth();

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-medium whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
      isActive
        ? 'text-[#F5B82E] border-b border-[#F5B82E]'
        : 'text-[#D4D4D8] hover:text-[#F5F5F7]'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-[#08080A] text-[#F5F5F7]">
      {/* Clean 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 bg-[#08080A]/95 backdrop-blur-md border-b border-[#27272F]">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark */}
          <Link to="/" className="whitespace-nowrap shrink-0" aria-label="GH LEAGUES Home">
            <BrandMark size="sm" />
          </Link>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7">
            <NavLink to="/tournaments" className={navLinkClass}>
              Tournaments
            </NavLink>
            <NavLink to="/leaderboard" className={navLinkClass}>
              Leaderboard
            </NavLink>
            <NavLink to="/results" className={navLinkClass}>
              Results
            </NavLink>
            <NavLink to="/teams" className={navLinkClass}>
              Teams
            </NavLink>
            <NavLink to="/winners" className={navLinkClass}>
              Winners
            </NavLink>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="hidden md:flex items-center shrink-0">
            {user ? (
              <Link
                to={isAdmin ? '/admin/dashboard' : '/player/dashboard'}
                className="px-4 py-2 text-sm font-semibold bg-[#F5B82E] text-[#08080A] rounded-lg hover:bg-[#E0A21B] transition-colors whitespace-nowrap shrink-0"
              >
                {isAdmin ? 'Admin Portal' : 'Player Portal'}
              </Link>
            ) : (
              <Link
                to="/login"
                className="px-4 py-2 text-sm font-semibold bg-[#F5B82E] text-[#08080A] rounded-lg hover:bg-[#E0A21B] transition-colors whitespace-nowrap shrink-0"
              >
                Player Login
              </Link>
            )}
          </div>

          <button
            type="button"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileOpen((v) => !v)}
            className="md:hidden p-2 rounded-lg text-[#F5F5F7] hover:bg-[#17171C] min-w-[44px] min-h-[44px] flex items-center justify-center"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="md:hidden bg-[#111114] border-b border-[#27272F] px-6 py-4 space-y-3">
            {[
              { to: '/', label: 'Home' },
              { to: '/tournaments', label: 'Tournaments' },
              { to: '/leaderboard', label: 'Leaderboard' },
              { to: '/results', label: 'Match Results' },
              { to: '/teams', label: 'Teams' },
              { to: '/winners', label: 'Winners' },
              { to: '/contact', label: 'About & Contact' },
            ].map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="block py-2 text-sm font-medium text-[#E4E4E7] hover:text-[#F5B82E]"
              >
                {item.label}
              </Link>
            ))}
            <div className="pt-3 border-t border-[#27272F] flex flex-col gap-2">
              {user ? (
                <Link
                  to={isAdmin ? '/admin/dashboard' : '/player/dashboard'}
                  onClick={() => setMobileOpen(false)}
                  className="w-full text-center py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg"
                >
                  Open {isAdmin ? 'Admin Portal' : 'Player Portal'}
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMobileOpen(false)}
                    className="w-full text-center py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg"
                  >
                    Player Login
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMobileOpen(false)}
                    className="w-full text-center py-2.5 border border-[#27272F] text-[#F5F5F7] font-medium text-sm rounded-lg"
                  >
                    Register Squad
                  </Link>
                </>
              )}
              <Link
                to="/admin/login"
                onClick={() => setMobileOpen(false)}
                className="w-full text-center py-2 text-xs text-[#A1A1AA] hover:text-[#F5B82E]"
              >
                Admin Login
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-[#0C0C0F] border-t border-[#27272F] mt-16">
        <div className="max-w-[1280px] mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="space-y-4">
            <BrandMark size="md" />
            <p className="text-sm text-[#A1A1AA] leading-relaxed max-w-xs">
              Play Hard. Win Big. Rule the Battle. Competitive Free Fire squad tournaments with verified scoring and prize payouts.
            </p>
          </div>

          <div>
            <h3 className="font-display text-lg font-bold text-[#F5F5F7] mb-4">Quick Links</h3>
            <ul className="space-y-2.5 text-sm text-[#A1A1AA]">
              <li><Link to="/" className="hover:text-[#F5B82E] transition-colors">Home</Link></li>
              <li><Link to="/tournaments" className="hover:text-[#F5B82E] transition-colors">Tournaments</Link></li>
              <li><Link to="/leaderboard" className="hover:text-[#F5B82E] transition-colors">Leaderboard</Link></li>
              <li><Link to="/results" className="hover:text-[#F5B82E] transition-colors">Match Results</Link></li>
              <li><Link to="/teams" className="hover:text-[#F5B82E] transition-colors">Teams</Link></li>
              <li><Link to="/winners" className="hover:text-[#F5B82E] transition-colors">Winners</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-lg font-bold text-[#F5F5F7] mb-4">Portals & Policies</h3>
            <ul className="space-y-2.5 text-sm text-[#A1A1AA]">
              <li><Link to="/login" className="hover:text-[#F5B82E] transition-colors">Player Login</Link></li>
              <li><Link to="/register" className="hover:text-[#F5B82E] transition-colors">Register Account</Link></li>
              <li><Link to="/admin/login" className="hover:text-[#F5B82E] transition-colors">Admin Login</Link></li>
              <li><Link to="/contact" className="hover:text-[#F5B82E] transition-colors">About Us & Contact</Link></li>
              <li><Link to="/contact#policies" className="hover:text-[#F5B82E] transition-colors">Terms, Privacy & Refunds</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-lg font-bold text-[#F5F5F7] mb-4">Community</h3>
            <ul className="space-y-2.5 text-sm text-[#A1A1AA]">
              <li><a href="https://instagram.com" target="_blank" rel="noreferrer" className="hover:text-[#F5B82E] transition-colors">Instagram</a></li>
              <li><a href="https://youtube.com" target="_blank" rel="noreferrer" className="hover:text-[#F5B82E] transition-colors">YouTube</a></li>
              <li><a href="https://whatsapp.com" target="_blank" rel="noreferrer" className="hover:text-[#F5B82E] transition-colors">WhatsApp Channel</a></li>
              <li><a href="https://discord.com" target="_blank" rel="noreferrer" className="hover:text-[#F5B82E] transition-colors">Discord Server</a></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-[#1E1E25]">
          <div className="max-w-[1280px] mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#71717A]">
            <span>© {new Date().getFullYear()} GH LEAGUES. All rights reserved.</span>
            <span>Official Free Fire Tournament Management Platform</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
