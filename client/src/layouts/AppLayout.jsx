import { useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Headset, Menu, Ticket, Plus, Users, UsersRound, Tags, UserRound, LogOut, X, Layers3, Clock3, BookOpen } from 'lucide-react';
import { Alert } from '../components/Alert.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const ROLE_NAV = {
  EMPLOYEE: [
    { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
    { label: 'My Tickets', to: '/tickets/mine', icon: Ticket },
    { label: 'Create Ticket', to: '/tickets/new', icon: Plus },
    { label: 'Profile', to: '/profile', icon: UserRound },
  ],
  AGENT: [
    { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
    { label: 'My Queue', to: '/queue/mine', icon: Ticket },
    { label: 'Team Queue', to: '/queue/team', icon: UsersRound },
    { label: 'All Accessible Tickets', to: '/tickets/all', icon: Layers3 },
    { label: 'Knowledge Base', to: '/knowledge', icon: BookOpen },
    { label: 'Profile', to: '/profile', icon: UserRound },
  ],
  ADMIN: [
    { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
    { label: 'Tickets', to: '/admin/tickets', icon: Ticket },
    { label: 'Users', to: '/admin/users', icon: Users },
    { label: 'Teams', to: '/admin/teams', icon: UsersRound },
    { label: 'Categories', to: '/admin/categories', icon: Tags },
    { label: 'SLA policies', to: '/admin/sla', icon: Clock3 },
    { label: 'Knowledge Base', to: '/knowledge', icon: BookOpen },
    { label: 'Profile', to: '/profile', icon: UserRound },
  ],
};

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const logoutInProgressRef = useRef(false);
  const [logoutError, setLogoutError] = useState('');
  const navItems = ROLE_NAV[user.role] || ROLE_NAV.EMPLOYEE;

  async function handleLogout() {
    if (logoutInProgressRef.current) return;
    logoutInProgressRef.current = true;
    setIsLoggingOut(true);
    setLogoutError('');
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      setLogoutError(error.message || 'Unable to sign out. Please try again.');
    } finally {
      logoutInProgressRef.current = false;
      setIsLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {isMenuOpen && <button type="button" aria-label="Close navigation" onClick={() => setIsMenuOpen(false)} className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden" />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-200 bg-white transition-transform lg:translate-x-0 ${isMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-700 text-white"><Headset className="h-5 w-5" /></span>
            <span><span className="block text-base font-bold tracking-tight">FlowDesk</span><span className="block text-[11px] text-slate-500">IT Service Desk</span></span>
          </div>
          <button type="button" aria-label="Close navigation" onClick={() => setIsMenuOpen(false)} className="rounded-md p-2 text-slate-500 hover:bg-slate-100 lg:hidden"><X className="h-5 w-5" /></button>
        </div>
        <div className="px-4 pt-5"><p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Workspace</p></div>
        <nav aria-label="Primary navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {navItems.map((item) => {
            const NavIcon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} onClick={() => setIsMenuOpen(false)} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${isActive ? 'bg-indigo-50 text-indigo-800' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-950'}`}>
                <NavIcon className="h-[18px] w-[18px] shrink-0" />{item.label}
              </NavLink>
            );
          })}
        </nav>
        <div className="border-t border-slate-100 p-4">
          <div className="flex items-center gap-3 rounded-lg bg-slate-50 p-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-800">{user.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</div>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-900">{user.name}</p><p className="truncate text-xs text-slate-500">{user.email}</p></div>
          </div>
          <button onClick={handleLogout} type="button" disabled={isLoggingOut} aria-busy={isLoggingOut} className="mt-2 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-wait disabled:opacity-60"><LogOut className="h-[18px] w-[18px]" />{isLoggingOut ? 'Signing out…' : 'Sign out'}</button>
        </div>
      </aside>

      <div className="lg:pl-72">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Open navigation" onClick={() => setIsMenuOpen(true)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"><Menu className="h-5 w-5" /></button>
            <div className="flex items-center gap-2 text-xs text-slate-500"><span className="hidden sm:inline">Workspace</span><span className="hidden sm:inline">/</span><span className="font-medium text-slate-800">{user.role[0] + user.role.slice(1).toLowerCase()}</span></div>
          </div>
          <NavLink to="/profile" className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50" aria-label="Open profile">
            <span className="hidden text-right sm:block"><span className="block text-sm font-medium text-slate-800">{user.name}</span><span className="block text-xs text-slate-500">{user.role}</span></span>
            <span className="grid h-8 w-8 place-items-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-800">{user.name.slice(0, 1).toUpperCase()}</span>
          </NavLink>
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
          {logoutError && <Alert variant="error" title="Sign out failed" className="mb-5">{logoutError}</Alert>}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
