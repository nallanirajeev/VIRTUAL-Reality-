'use client';

import type { ReactNode } from 'react';
import { motion } from 'framer-motion';

interface GlassCardProps {
  children: ReactNode;
  className?: string;
  glowColor?: 'cyan' | 'purple' | 'emerald' | 'amber' | 'rose';
}

const GLOW_CLASSES: Record<NonNullable<GlassCardProps['glowColor']>, string> = {
  cyan: 'hover:border-cyan-400/40 shadow-[0_0_40px_-15px_rgba(34,211,238,0.25)]',
  purple: 'hover:border-purple-400/40 shadow-[0_0_40px_-15px_rgba(168,85,247,0.25)]',
  emerald: 'hover:border-emerald-400/40 shadow-[0_0_40px_-15px_rgba(16,185,129,0.25)]',
  amber: 'hover:border-amber-400/40 shadow-[0_0_40px_-15px_rgba(245,158,11,0.25)]',
  rose: 'hover:border-rose-400/40 shadow-[0_0_40px_-15px_rgba(244,63,94,0.25)]',
};

export function GlassCard({
  children,
  className = '',
  glowColor = 'cyan',
}: GlassCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: 'easeOut' }}
      className={`glass-panel rounded-2xl p-5 transition-colors ${GLOW_CLASSES[glowColor]} ${className}`}
    >
      {children}
    </motion.div>
  );
}

interface ActionButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
}

export function ActionButton({
  children,
  variant = 'primary',
  loading = false,
  disabled,
  className = '',
  ...props
}: ActionButtonProps) {
  const styles = {
    primary:
      'bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-semibold hover:from-cyan-300 hover:to-blue-400 shadow-lg shadow-cyan-500/20',
    secondary:
      'bg-slate-800/90 text-slate-100 border border-slate-700 hover:bg-slate-700/80 hover:border-slate-500',
    danger:
      'bg-gradient-to-r from-rose-500 to-red-600 text-white font-semibold hover:from-rose-400 hover:to-red-500 shadow-lg shadow-rose-500/20',
    ghost:
      'bg-transparent text-slate-300 hover:bg-slate-800/60 hover:text-white',
  }[variant];

  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm transition-all active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 ${styles} ${className}`}
      {...props}
    >
      {loading ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : null}
      {children}
    </button>
  );
}
