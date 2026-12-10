import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const { profile, firebaseUser, unreadNotifications, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    navigate('/');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'bg-navy-800 text-cyan-300'
        : 'text-slate-200 hover:bg-navy-800/70 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-navy-800 bg-navy-900/95 backdrop-blur">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-cyan-400 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-navy-950"
      >
        Skip to main content
      </a>

      <nav
        className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8"
        aria-label="Primary Navigation"
      >
        <Link
          to="/"
          className="flex items-center gap-2.5 text-white focus:outline-none"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-blue to-brand-cyan shadow-sm">
            <Search className="h-5 w-5 text-white" aria-hidden="true" />
          </span>
          <div className="leading-tight">
            <span className="block text-base font-bold tracking-tight text-white">
              Lost &amp; Found Detective
            </span>
            <span className="block text-[11px] font-medium text-cyan-300">
              AI-Assisted Recovery
            </span>
          </div>
        </Link>

        {/* Desktop Nav */}
        <div className="hidden items-center gap-1 md:flex">
          <NavLink to="/browse" className={navLinkClass}>
            Browse Reports
          </NavLink>
          <NavLink to="/report/lost" className={navLinkClass}>
            Report Lost
          </NavLink>
          <NavLink to="/report/found" className={navLinkClass}>
            Report Found
          </NavLink>
          {firebaseUser && (
            <>
              <NavLink to="/dashboard" className={navLinkClass}>
                <span className="inline-flex items-center gap-1.5">
                  <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                  Dashboard
                </span>
              </NavLink>
              <NavLink to="/matches" className={navLinkClass}>
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Matches
                </span>
              </NavLink>
              {profile?.role === 'admin' && (
                <NavLink to="/admin" className={navLinkClass}>
                  <span className="inline-flex items-center gap-1.5 text-cyan-300">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    Admin
                  </span>
                </NavLink>
              )}
            </>
          )}
        </div>

        {/* Desktop Auth & Notifications */}
        <div className="hidden items-center gap-3 md:flex">
          {firebaseUser ? (
            <>
              <Link
                to="/notifications"
                className="relative rounded-lg p-2 text-slate-200 transition hover:bg-navy-800 hover:text-white"
                aria-label={`Notifications (${unreadNotifications} unread)`}
              >
                <Bell className="h-5 w-5" aria-hidden="true" />
                {unreadNotifications > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-cyan px-1 text-[11px] font-bold text-navy-950">
                    {unreadNotifications > 99 ? '99+' : unreadNotifications}
                  </span>
                )}
              </Link>
              <div className="hidden text-right lg:block">
                <p className="text-xs font-semibold text-white">
                  {profile?.displayName || firebaseUser.email}
                </p>
                <p className="text-[11px] uppercase tracking-wider text-cyan-300">
                  {profile?.role || 'user'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-navy-700 bg-navy-800 px-3 py-2 text-xs font-semibold text-slate-100 transition hover:bg-navy-700"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign Out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-navy-800 hover:text-white"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-brand-blue px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800"
              >
                Create Account
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          className="inline-flex items-center justify-center rounded-lg p-2 text-slate-200 hover:bg-navy-800 md:hidden"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="mobile-menu"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {mobileOpen ? (
            <X className="h-6 w-6" aria-hidden="true" />
          ) : (
            <Menu className="h-6 w-6" aria-hidden="true" />
          )}
        </button>
      </nav>

      {mobileOpen && (
        <div
          id="mobile-menu"
          className="border-t border-navy-800 bg-navy-900 px-4 pb-4 pt-2 md:hidden"
        >
          <div className="flex flex-col gap-1">
            <NavLink
              to="/browse"
              className={navLinkClass}
              onClick={() => setMobileOpen(false)}
            >
              Browse Reports
            </NavLink>
            <NavLink
              to="/report/lost"
              className={navLinkClass}
              onClick={() => setMobileOpen(false)}
            >
              Report Lost Item
            </NavLink>
            <NavLink
              to="/report/found"
              className={navLinkClass}
              onClick={() => setMobileOpen(false)}
            >
              Report Found Item
            </NavLink>
            {firebaseUser ? (
              <>
                <NavLink
                  to="/dashboard"
                  className={navLinkClass}
                  onClick={() => setMobileOpen(false)}
                >
                  Dashboard
                </NavLink>
                <NavLink
                  to="/matches"
                  className={navLinkClass}
                  onClick={() => setMobileOpen(false)}
                >
                  Match Results
                </NavLink>
                <NavLink
                  to="/notifications"
                  className={navLinkClass}
                  onClick={() => setMobileOpen(false)}
                >
                  Notifications ({unreadNotifications})
                </NavLink>
                {profile?.role === 'admin' && (
                  <NavLink
                    to="/admin"
                    className={navLinkClass}
                    onClick={() => setMobileOpen(false)}
                  >
                    Admin Dashboard
                  </NavLink>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-2 flex items-center gap-2 rounded-lg bg-navy-800 px-3 py-2 text-left text-sm font-semibold text-white"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign Out
                </button>
              </>
            ) : (
              <div className="mt-2 flex gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-lg border border-navy-700 px-3 py-2 text-center text-sm font-medium text-white"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-lg bg-brand-blue px-3 py-2 text-center text-sm font-semibold text-white"
                >
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
