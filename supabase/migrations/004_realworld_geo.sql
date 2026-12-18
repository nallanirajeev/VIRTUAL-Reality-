-- ============================================================================
-- Aether Arena: Real-World Outdoor GPS & Map Safe-Zone Coordinates
-- Migration 004: Add Geographic Coordinates and Expand Outdoor Play-Area Bounds
-- ============================================================================

alter table public.rooms
  drop constraint if exists rooms_play_area_width_check,
  drop constraint if exists rooms_play_area_depth_check;

alter table public.rooms
  add column if not exists arena_center_lat double precision,
  add column if not exists arena_center_lng double precision,
  add column if not exists arena_radius_meters real not null default 80
    check (arena_radius_meters between 15 and 1000),
  add constraint rooms_play_area_width_check check (play_area_width between 4 and 2000),
  add constraint rooms_play_area_depth_check check (play_area_depth between 4 and 2000);

alter table public.matches
  add column if not exists arena_center_lat double precision,
  add column if not exists arena_center_lng double precision,
  add column if not exists arena_radius_meters real not null default 80
    check (arena_radius_meters between 15 and 1000);

alter table public.match_players
  add column if not exists lat double precision,
  add column if not exists lng double precision,
  add column if not exists heading_deg real not null default 0,
  add column if not exists gps_accuracy_m real;
