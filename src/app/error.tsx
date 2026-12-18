'use client';

import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { ActionButton, GlassCard } from '@/components/ui/primitives';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="arena-grid-bg flex min-h-screen items-center justify-center p-4">
      <GlassCard glowColor="rose" className="max-w-md space-y-4 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-400" />
        <h1 className="text-xl font-black text-white">Arena Telemetry Error</h1>
        <p className="text-xs text-slate-300">
          {error.message || 'An unexpected error occurred in the application.'}
        </p>
        <div className="flex gap-3">
          <ActionButton type="button" onClick={reset} className="flex-1">
            Retry
          </ActionButton>
          <Link
            href="/dashboard"
            className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-slate-800"
          >
            Dashboard
          </Link>
        </div>
      </GlassCard>
    </main>
  );
}
