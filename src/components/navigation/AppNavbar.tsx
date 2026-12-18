'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Crosshair,
  LayoutDashboard,
  LogOut,
  PlusSquare,
  QrCode,
  Settings,
  Shield,
  Trophy,
  User,
} from 'lucide-react';
import { useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { isSupabaseConfigured } from '@/config/env';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Play', icon: LayoutDashboard },
  { href: '/modes', label: 'Modes', icon: Crosshair },
  { href: '/create-room', label: 'Create', icon: PlusSquare },
  { href: '/join-room', label: 'Join', icon: QrCode },
  { href: '/profile', label: 'Profile', icon: User },
  { href: '/statistics', label: 'Stats', icon: Trophy },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function AppNavbar({ username }: { username?: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      if (isSupabaseConfigured()) {
        const supabase = getSupabaseBrowserClient();
        await supabase.auth.signOut();
      }
      router.push('/auth/login');
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#050814]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600 text-slate-950 shadow-lg shadow-cyan-500/20">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-sm font-bold tracking-wider text-white">
              AETHER ARENA
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-widest text-cyan-400">
              WebAR Battle Royale
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-cyan-400/15 text-cyan-300 border border-cyan-400/30'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {username ? (
            <span className="hidden rounded-full border border-slate-700 bg-slate-900/90 px-3 py-1 text-xs font-medium text-slate-200 sm:inline-block">
              @{username}
            </span>
          ) : null}
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{signingOut ? 'Exiting...' : 'Logout'}</span>
          </button>
        </div>
      </div>

      {/* Mobile bottom-scrollable pill bar */}
      <nav className="flex gap-1 overflow-x-auto border-t border-slate-800/60 px-3 py-2 md:hidden">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                active
                  ? 'bg-cyan-400/20 text-cyan-300 border border-cyan-400/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
