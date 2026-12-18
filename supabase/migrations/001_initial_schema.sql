-- ============================================================================
-- Aether Arena: Real-World WebAR Multiplayer Battle Royale
-- Migration 001: Core Tables, Constraints, Indexes, Triggers & RLS Policies
-- ============================================================================

create extension if not exists pgcrypto;
create extension if not exists citext;

-- ----------------------------------------------------------------------------
-- Helper: updated_at trigger
-- ----------------------------------------------------------------------------
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. Player Profiles
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username citext not null unique
    check (char_length(username::text) between 3 and 24 and username::text ~ '^[a-zA-Z0-9_]+$'),
  display_name text not null
    check (char_length(display_name) between 1 and 40),
  avatar_id text not null default 'cyber-vanguard',
  avatar_color text not null default '#22d3ee'
    check (avatar_color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Player Statistics
-- ----------------------------------------------------------------------------
create table if not exists public.player_statistics (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  matches_played integer not null default 0 check (matches_played >= 0),
  wins integer not null default 0 check (wins >= 0),
  eliminations integer not null default 0 check (eliminations >= 0),
  deaths integer not null default 0 check (deaths >= 0),
  damage_dealt integer not null default 0 check (damage_dealt >= 0),
  total_survival_seconds integer not null default 0 check (total_survival_seconds >= 0),
  solo_wins integer not null default 0 check (solo_wins >= 0),
  duo_wins integer not null default 0 check (duo_wins >= 0),
  squad_wins integer not null default 0 check (squad_wins >= 0),
  custom_wins integer not null default 0 check (custom_wins >= 0),
  updated_at timestamptz not null default now()
);

create trigger trg_player_statistics_updated_at
  before update on public.player_statistics
  for each row execute function public.handle_updated_at();

-- Automatically provision profile + statistics row when a user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_username text;
  safe_username text;
  safe_display text;
begin
  raw_username := coalesce(new.raw_user_meta_data ->> 'username', '');
  raw_username := regexp_replace(raw_username, '[^a-zA-Z0-9_]', '', 'g');

  if char_length(raw_username) < 3 then
    safe_username := 'agent_' || substr(replace(new.id::text, '-', ''), 1, 8);
  else
    safe_username := substr(raw_username, 1, 20);
  end if;

  -- Guarantee uniqueness if colliding
  if exists (select 1 from public.profiles where username = safe_username::citext) then
    safe_username := substr(safe_username, 1, 14) || '_' || substr(replace(new.id::text, '-', ''), 1, 5);
  end if;

  safe_display := coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), safe_username);
  safe_display := substr(safe_display, 1, 40);

  insert into public.profiles (id, username, display_name, avatar_id, avatar_color)
  values (
    new.id,
    safe_username::citext,
    safe_display,
    coalesce(nullif(new.raw_user_meta_data ->> 'avatar_id', ''), 'cyber-vanguard'),
    case
      when (new.raw_user_meta_data ->> 'avatar_color') ~ '^#[0-9a-fA-F]{6}$'
        then new.raw_user_meta_data ->> 'avatar_color'
      else '#22d3ee'
    end
  )
  on conflict (id) do nothing;

  insert into public.player_statistics (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 3. Rooms & Isolated Secrets
-- ----------------------------------------------------------------------------
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  room_code varchar(10) not null unique
    check (room_code ~ '^[A-Z0-9]{6,10}$'),
  host_id uuid not null references public.profiles(id) on delete cascade,
  game_mode text not null
    check (game_mode in ('SOLO', 'DUO', 'SQUAD', 'CUSTOM')),
  status text not null default 'waiting'
    check (status in ('waiting', 'starting', 'in_game', 'completed', 'expired', 'closed')),
  max_players integer not null check (max_players between 2 and 32),
  settings jsonb not null,
  play_area_width real not null default 16 check (play_area_width between 4 and 50),
  play_area_depth real not null default 16 check (play_area_depth between 4 and 50),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_rooms_status_expires on public.rooms (status, expires_at);
create index if not exists idx_rooms_host_id on public.rooms (host_id);

create trigger trg_rooms_updated_at
  before update on public.rooms
  for each row execute function public.handle_updated_at();

-- Isolated table for room password hashes so client RLS / Realtime can never leak hashes
create table if not exists public.room_secrets (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  password_hash text not null,
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. Room Members
-- ----------------------------------------------------------------------------
create table if not exists public.room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  team_number integer not null default 1 check (team_number >= 1),
  is_ready boolean not null default false,
  is_connected boolean not null default true,
  last_seen_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  unique (room_id, user_id)
);

create index if not exists idx_room_members_room on public.room_members (room_id);
create index if not exists idx_room_members_user on public.room_members (user_id);

-- ----------------------------------------------------------------------------
-- 5. Invitations (Hashed Tokens, Expiration & Revocation)
-- ----------------------------------------------------------------------------
create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  token_hash text not null unique,
  created_by uuid not null references public.profiles(id) on delete cascade,
  requires_password boolean not null default true,
  max_uses integer not null default 32 check (max_uses >= 1),
  uses_count integer not null default 0 check (uses_count >= 0),
  revoked_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_invitations_room on public.invitations (room_id);
create index if not exists idx_invitations_expires on public.invitations (expires_at);

-- ----------------------------------------------------------------------------
-- 6. Matches, Match Players & Match Events
-- ----------------------------------------------------------------------------
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  game_mode text not null check (game_mode in ('SOLO', 'DUO', 'SQUAD', 'CUSTOM')),
  status text not null default 'calibrating'
    check (status in ('calibrating', 'active', 'completed', 'aborted')),
  settings jsonb not null,
  zone_config jsonb not null,
  zone_center_x real not null default 0,
  zone_center_z real not null default 0,
  winner_user_id uuid references public.profiles(id) on delete set null,
  winner_team integer,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  last_zone_tick_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_matches_room on public.matches (room_id, created_at desc);
create index if not exists idx_matches_status on public.matches (status);

create table if not exists public.match_players (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  team_number integer not null check (team_number >= 1),
  hp integer not null check (hp >= 0),
  max_hp integer not null check (max_hp >= 1),
  ammo integer not null check (ammo >= 0),
  max_ammo integer not null check (max_ammo >= 1),
  is_reloading boolean not null default false,
  reload_ends_at timestamptz,
  last_shot_at timestamptz,
  is_alive boolean not null default true,
  eliminations integer not null default 0 check (eliminations >= 0),
  damage_dealt integer not null default 0 check (damage_dealt >= 0),
  placement integer,
  pos_x real not null default 0,
  pos_y real not null default 0,
  pos_z real not null default 0,
  yaw real not null default 0,
  calibrated boolean not null default false,
  last_pose_at timestamptz not null default now(),
  eliminated_at timestamptz,
  disconnected_at timestamptz,
  unique (match_id, user_id)
);

create index if not exists idx_match_players_match on public.match_players (match_id);
create index if not exists idx_match_players_user on public.match_players (user_id);

create table if not exists public.match_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  seq bigint not null,
  actor_id uuid references public.profiles(id) on delete set null,
  target_id uuid references public.profiles(id) on delete set null,
  event_type text not null check (
    event_type in (
      'match_start',
      'pose_sync',
      'shot_fired',
      'hit_confirmed',
      'reload_started',
      'player_eliminated',
      'zone_damage',
      'zone_stage_advance',
      'player_disconnected',
      'player_reconnected',
      'match_completed'
    )
  ),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_match_events_actor_seq
  on public.match_events (match_id, actor_id, seq)
  where actor_id is not null;

create unique index if not exists idx_match_events_system_seq
  on public.match_events (match_id, seq)
  where actor_id is null;

create index if not exists idx_match_events_match_created
  on public.match_events (match_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 7. Membership Helpers (SECURITY DEFINER avoids infinite recursion in RLS)
-- ----------------------------------------------------------------------------
create or replace function public.is_room_member(p_room_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = p_user_id
  );
$$;

create or replace function public.is_match_participant(p_match_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.match_players
    where match_id = p_match_id and user_id = p_user_id
  );
$$;

-- ----------------------------------------------------------------------------
-- 8. Row Level Security (RLS)
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.player_statistics enable row level security;
alter table public.rooms enable row level security;
alter table public.room_secrets enable row level security;
alter table public.room_members enable row level security;
alter table public.invitations enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;
alter table public.match_events enable row level security;

-- Profiles: authenticated users can view profiles (needed for lobby/match names) & edit own profile
create policy "Profiles readable by authenticated users"
  on public.profiles for select
  to authenticated
  using (true);

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Statistics: readable by authenticated users; updated ONLY by server/RPC
create policy "Statistics readable by authenticated users"
  on public.player_statistics for select
  to authenticated
  using (true);

-- Room secrets: ZERO policies for anon/authenticated -> only service_role / SECURITY DEFINER RPCs
-- Invitations: readable only by the room host (never token_hash directly needed by other clients)
create policy "Host can view own room invitations"
  on public.invitations for select
  to authenticated
  using (created_by = auth.uid());

-- Rooms: visible to members or host
create policy "Room visible to host or members"
  on public.rooms for select
  to authenticated
  using (host_id = auth.uid() or public.is_room_member(id, auth.uid()));

-- Room members: visible to members of the same room
create policy "Room members visible to same room participants"
  on public.room_members for select
  to authenticated
  using (public.is_room_member(room_id, auth.uid()));

-- Matches, Match Players, Match Events: visible ONLY to participants of the match;
-- all writes go through authenticated API routes + atomic PostgreSQL RPCs
create policy "Matches visible to participants"
  on public.matches for select
  to authenticated
  using (public.is_match_participant(id, auth.uid()));

create policy "Match players visible to participants"
  on public.match_players for select
  to authenticated
  using (public.is_match_participant(match_id, auth.uid()));

create policy "Match events visible to participants"
  on public.match_events for select
  to authenticated
  using (public.is_match_participant(match_id, auth.uid()));

-- ----------------------------------------------------------------------------
-- 9. Realtime Publication Setup
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.rooms;
    alter publication supabase_realtime add table public.room_members;
    alter publication supabase_realtime add table public.matches;
    alter publication supabase_realtime add table public.match_players;
  end if;
exception
  when duplicate_object then null;
end $$;
