-- ============================================================================
-- Aether Arena: Explicit Role Grants for Supabase API Roles
-- Migration 003: Grant privileges on public schema objects to service_role
-- and RLS-protected read/profile permissions to authenticated users.
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

-- Server-only admin client (sb_secret_ / service_role) gets full access
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Authenticated browser clients get strictly RLS-scoped access
-- Note: public.room_secrets intentionally receives NO grants for anon or authenticated
grant select, update on table public.profiles to authenticated;
grant select on table
  public.player_statistics,
  public.rooms,
  public.room_members,
  public.invitations,
  public.matches,
  public.match_players,
  public.match_events
to authenticated;

grant execute on function
  public.is_room_member(uuid, uuid),
  public.is_match_participant(uuid, uuid)
to authenticated;

-- Ensure any future migrations also grant service_role access automatically
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
