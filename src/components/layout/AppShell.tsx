import { LogOut, Menu, X, type LucideIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { Profile } from '../../types/database.ts';
import { Avatar } from '../ui/Avatar.tsx';

export interface NavItem {
  id: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  /** Listed in the menu and sidebar, not in the bottom tab bar. */
  menuOnly?: boolean;
}

interface AppShellProps {
  profile: Profile;
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  onSignOut: () => void;
  pageTitle: string;
  headerAction?: ReactNode;
  avatarUrl?: string;
  children: ReactNode;
}

export function AppShell({
  profile,
  navItems,
  activeTab,
  onSelectTab,
  onSignOut,
  pageTitle,
  headerAction,
  avatarUrl,
  children,
}: AppShellProps) {
  const roleLabel = profile.role === 'admin' ? 'Administrator' : 'Student';
  const contextLine =
    profile.role === 'admin'
      ? profile.email
      : profile.academic_classes?.title
        ? profile.academic_classes.title
        : profile.academic_classes
        ? `${profile.branches?.code ?? profile.academic_classes.branches?.code ?? ''} · Sem ${profile.academic_classes.semester} · Sec ${profile.academic_classes.section}`
        : profile.email;

  const tabItems = navItems.filter((item) => !item.menuOnly);
  const [menuOpen, setMenuOpen] = useState(false);

  // The back button closes the menu.
  useEffect(() => {
    const onPop = () => setMenuOpen(false);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openMenu = () => {
    window.history.pushState({ app: true, tab: activeTab, menu: true }, '');
    setMenuOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold"
      >
        Skip to content
      </a>

      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-slate-200 px-6">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Attendance
          </span>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[42px] w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.id === 'settings' ? (
                  <Avatar url={avatarUrl} name={profile.full_name} className="h-[18px] w-[18px] text-xs" />
                ) : (
                  <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-[#1D4ED8]' : 'text-slate-400'}`} />
                )}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="mb-3 min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{profile.full_name}</p>
            <p className="truncate text-xs text-slate-500">
              {roleLabel} · {contextLine}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            Sign out
          </button>
        </div>
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 lg:hidden" onClick={() => window.history.back()}>
          <nav
            aria-label="Menu"
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-72 max-w-[85%] flex-col overflow-y-auto bg-white p-4"
          >
            <div className="mb-4 flex items-center justify-between">
              <p className="truncate text-base font-bold text-slate-900">{profile.full_name}</p>
              <button
                type="button"
                onClick={() => window.history.back()}
                aria-label="Close menu"
                className="flex h-11 w-11 items-center justify-center rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setMenuOpen(false);
                }}
                className={`flex min-h-[48px] items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                  activeTab === item.id ? 'bg-[#EFF6FF] text-[#1D4ED8]' : 'text-slate-700'
                }`}
              >
                <item.icon className="h-5 w-5" />
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={onSignOut}
              className="mt-2 flex min-h-[48px] items-center gap-3 rounded-lg px-3 text-sm font-medium text-red-700"
            >
              <LogOut className="h-5 w-5" />
              Sign out
            </button>
          </nav>
        </div>
      )}

      {/* Main Content Region */}
      <div className="lg:pl-64">
        {/* Compact Sticky Top Bar (56px mobile = ~6.6% of 844px viewport) */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm sm:px-6 lg:h-16 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={openMenu}
              aria-label="Open menu"
              aria-expanded={menuOpen}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg lg:hidden"
            >
              <Menu className="h-6 w-6 text-white" />
            </button>
            <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap lg:hidden">
              Attendance
            </span>
            <span className="hidden text-slate-300 lg:hidden" aria-hidden="true">
              /
            </span>
            <h1 className="truncate text-base font-semibold text-slate-900 lg:text-lg">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerAction}
            <Avatar url={avatarUrl} name={profile.full_name} className="h-9 w-9 text-sm ring-2 ring-white" />
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main id="main" key={activeTab} className="mx-auto max-w-6xl px-4 pb-32 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (58px + safe area <= 8% of viewport; total sticky < 15%) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white pb-safe lg:hidden tabbar"
      >
        <div
          className="grid h-[68px] items-center gap-1 px-1"
          style={{ gridTemplateColumns: `repeat(${tabItems.length}, minmax(0, 1fr))` }}
        >
          {tabItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`tab3d flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 ${
                  active ? 'tab3d-active text-white' : 'text-slate-700'
                }`}
              >
                {item.id === 'settings' ? (
                  <Avatar url={avatarUrl} name={profile.full_name} className="h-5 w-5 text-xs" />
                ) : (
                  <Icon className="h-5 w-5 shrink-0" />
                )}
                <span className="truncate text-xs font-medium tracking-tight max-w-full">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
