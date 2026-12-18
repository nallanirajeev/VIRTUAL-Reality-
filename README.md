# Aether Arena — Real-World WebAR Multiplayer Battle Royale

A production-structured, browser-based Augmented Reality multiplayer battle royale built with **Next.js App Router (16.5)**, **React 19**, **TypeScript**, **Tailwind CSS**, **Three.js / React Three Fiber**, **WebRTC `getUserMedia`**, **Supabase (Auth, PostgreSQL, Realtime)**, and **Vercel Serverless API Routes**.

> **Virtual Combat & Safety Notice:** All weapons, projectiles, damage, and shrinking safe zones are 100% virtual. All play areas are stationary and bounded; never play while driving, crossing roads, or in unsafe locations.

---

## 1. Architecture & Technology Stack

- **Frontend & UI:** Next.js App Router (`src/app`), React 19, TypeScript (`strict: true`), Tailwind CSS v4, Framer Motion, Lucide Icons.
- **3D & WebAR Engine:** Three.js (`0.187`), `@react-three/fiber` (`9.x`), `@react-three/drei` (`10.x`), `jsQR` (real-time QR invitation + AR calibration marker decoder), WebRTC `getUserMedia` rear camera feed, ambient frame lighting estimation, WebXR capability detection, and DeviceOrientation sensor aiming with touch-drag fallback.
- **Backend & Database:** Supabase Authentication, Supabase PostgreSQL with Row Level Security (RLS) + atomic `SECURITY DEFINER` RPCs (`process_authoritative_shot`, `finalize_match_if_needed`, `cleanup_expired_rooms`), Supabase Realtime (Presence + Broadcast + Postgres Changes), and Node.js Vercel API Routes.
- **Security:**
  - Room passwords hashed with Node `crypto.scrypt` + 16-byte random salt, isolated inside `public.room_secrets` (zero client RLS access).
  - QR invitations signed with HMAC-SHA256 (`INVITATION_SIGNING_SECRET`), stored as SHA-256 hashes in `public.invitations`, with expiration and host revocation.
  - Combat HP, ammo, fire-rate limits, friendly-fire rules, hit validation (`validateVirtualHit`), and safe-zone damage are strictly server-authoritative.

### Note on Vercel Serverless vs Dedicated Multiplayer Servers
Vercel serverless functions host all Next.js pages and authoritative HTTP API endpoints (`/api/rooms/*`, `/api/invitations/*`, `/api/matches/*`), while **Supabase Realtime** handles low-latency WebSocket pose/VFX broadcasting and **Supabase PostgreSQL RPCs** maintain persistent atomic match state across serverless invocations. You do **not** need a separate VPS or game server to deploy on Vercel + Supabase. (If you ever scale to ultra-high-frequency 60Hz server-simulated physics, you can optionally extract `/api/matches/[matchId]/tick` into a dedicated Node WebSocket worker on Fly.io or Railway.)

---

## 2. Environment Variables

Copy `.env.example` to `.env.local` for local development or configure in Vercel Project Settings:

| Variable | Visibility | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Your Supabase project URL (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Your Supabase anonymous/publishable key |
| `NEXT_PUBLIC_APP_URL` | Public | Canonical deployed Vercel URL (`https://your-app.vercel.app`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-Only** | Used strictly inside server API routes (`src/lib/supabase/admin.ts`) |
| `INVITATION_SIGNING_SECRET` | **Server-Only** | Random secret (32+ chars) for signing QR invitation tokens |
| `CRON_SECRET` | **Server-Only** | Bearer secret for `/api/cron/cleanup` hourly room expiration cleanup |

---

## 3. Supabase Setup Instructions

1. Create a new project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase dashboard (or use the Supabase CLI `supabase db push`) and execute migrations in order:
   1. `supabase/migrations/001_initial_schema.sql`
   2. `supabase/migrations/002_authoritative_rpc.sql`
3. Verify under **Database → Publications → `supabase_realtime`** that `rooms`, `room_members`, `matches`, and `match_players` are enabled.
4. Under **Authentication → Providers**, ensure **Email** provider is enabled, and configure **Site URL** + **Redirect URLs** to include your Vercel domain (`https://*.vercel.app/**`).
5. Retrieve **Project URL**, **anon public key**, and **service_role secret key** from **Project Settings → API**.

---

## 4. Vercel Deployment Instructions

1. Push this repository to GitHub.
2. Open [vercel.com/new](https://vercel.com/new) and import your GitHub repository.
3. Add all 6 environment variables from Section 2 under **Environment Variables**.
4. Leave Build Command as `npm run build` and Output Directory as Next.js default.
5. Deploy! `vercel.json` automatically configures the hourly `/api/cron/cleanup` job (Vercel Hobby supports daily cron or Pro supports hourly; adjust `vercel.json` schedule to `0 0 * * *` if deploying on Vercel Hobby free tier).
6. Open your deployed HTTPS URL on smartphones (`https://...` is required by browsers for rear camera `getUserMedia` and `DeviceOrientation` permissions).

---

## 5. Verification & Physical Device Testing Checklist

Automated checks (`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`) verify TypeScript strictness, unit/integration API logic, security hashing/signing, game modes, safe-zone math, hit validation, and production bundling.

Because camera streams, WebXR hit-testing, gyroscope orientation, and cross-network cellular latency depend on real smartphone hardware, verify the following on **two or more physical devices** (e.g. Android Chrome + iOS Safari) over separate internet connections after deploying to Vercel HTTPS:

1. Rear camera feed renders continuously behind transparent Three.js WebGL graphics.
2. QR invitation scanning from phone camera opens `/join-room?token=...`, validates token, prompts password, and connects to `/lobby/[roomCode]`.
3. Shared AR calibration marker snaps co-located devices to the same origin, and manual floor anchor aligns remote friends onto the shared coordinate grid.
4. Host match start transitions all connected players simultaneously into `/game/[matchId]`.
5. Virtual shooting, hit flashes, HP synchronization, elimination state, 3-stage shrinking zones, disconnect/reconnect recovery, and match completion statistics update accurately across devices.
