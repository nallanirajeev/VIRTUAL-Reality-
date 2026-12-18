import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <main className="arena-grid-bg flex min-h-screen items-center justify-center p-4">
      <div className="glass-panel max-w-md space-y-4 rounded-2xl p-6 text-center">
        <p className="text-xs font-bold uppercase tracking-widest text-cyan-400">
          404 • Sector Not Found
        </p>
        <h1 className="text-2xl font-black text-white">Arena Route Unavailable</h1>
        <p className="text-xs text-slate-300">
          The requested lobby, match, or console sector does not exist or has expired.
        </p>
        <Link
          href="/dashboard"
          className="inline-block rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-5 py-3 text-sm font-bold text-slate-950"
        >
          Return to Command Console
        </Link>
      </div>
    </main>
  );
}
