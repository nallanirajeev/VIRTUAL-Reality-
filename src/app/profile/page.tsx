'use client';

import { useEffect, useState } from 'react';
import { Save, UserCheck } from 'lucide-react';
import { AppNavbar } from '@/components/navigation/AppNavbar';
import { ActionButton, GlassCard } from '@/components/ui/primitives';
import { AVATAR_PRESETS } from '@/constants/game';

export default function ProfilePage() {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatarId, setAvatarId] = useState<string>(AVATAR_PRESETS[0].id);
  const [avatarColor, setAvatarColor] = useState<string>(AVATAR_PRESETS[0].defaultColor);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/players/profile')
      .then(async (r) => {
        const d = await r.json();
        if (r.ok && d.profile) {
          setUsername(d.profile.username);
          setDisplayName(d.profile.displayName);
          setAvatarId(d.profile.avatarId);
          setAvatarColor(d.profile.avatarColor);
        } else {
          setError(d.error ?? 'Failed to load profile');
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(null);

    try {
      const res = await fetch('/api/players/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          displayName: displayName.trim(),
          avatarId,
          avatarColor,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Failed to update profile');
        return;
      }
      setSavedNotice('Operative profile updated across all lobbies and AR avatars.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="arena-grid-bg min-h-screen pb-16">
      <AppNavbar username={username} />
      <main className="mx-auto max-w-2xl space-y-6 px-4 pt-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
            Identity & Avatar
          </p>
          <h1 className="mt-1 text-3xl font-black text-white">Operative Profile</h1>
        </div>

        <GlassCard>
          {loading ? (
            <p className="text-sm text-slate-400">Loading profile...</p>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              {error ? (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                  {error}
                </div>
              ) : null}
              {savedNotice ? (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                  {savedNotice}
                </div>
              ) : null}

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-300">
                  Unique Username
                </label>
                <div className="relative">
                  <UserCheck className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 py-2.5 pl-10 pr-4 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-300">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-300">
                  3D Avatar Chassis & Accent Color
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {AVATAR_PRESETS.map((preset) => (
                    <button
                      type="button"
                      key={preset.id}
                      onClick={() => {
                        setAvatarId(preset.id);
                        setAvatarColor(preset.defaultColor);
                      }}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                        avatarId === preset.id
                          ? 'border-cyan-400 bg-cyan-400/15 text-white'
                          : 'border-slate-700 bg-slate-900/70 text-slate-300'
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: preset.defaultColor }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <ActionButton type="submit" loading={saving} className="w-full">
                <Save className="h-4 w-4" />
                Save Operative Profile
              </ActionButton>
            </form>
          )}
        </GlassCard>
      </main>
    </div>
  );
}
