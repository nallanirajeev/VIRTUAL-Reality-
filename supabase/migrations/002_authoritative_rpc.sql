-- ============================================================================
-- Aether Arena: Authoritative Server RPC Functions & Expiration Cleanup
-- Migration 002: Atomic Transactions for Combat, Zone Ticks & Match Cleanup
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Cleanup expired/abandoned rooms and stale matches
-- ----------------------------------------------------------------------------
create or replace function public.cleanup_expired_rooms()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  affected_count integer := 0;
begin
  -- Expire waiting rooms past their expiration timestamp
  update public.rooms
  set status = 'expired'
  where status in ('waiting', 'starting')
    and expires_at < now();

  get diagnostics affected_count = row_count;

  -- Abort calibrating/active matches whose parent room expired > 1 hour ago
  update public.matches m
  set status = 'aborted',
      ended_at = coalesce(m.ended_at, now())
  from public.rooms r
  where m.room_id = r.id
    and m.status in ('calibrating', 'active')
    and r.expires_at < now() - interval '1 hour';

  -- Remove closed/expired rooms older than 24 hours (cascades room_members/invitations)
  delete from public.rooms
  where status in ('expired', 'closed', 'completed')
    and updated_at < now() - interval '24 hours';

  return affected_count;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Atomic Match Finalization + Player Statistics Aggregation
-- ----------------------------------------------------------------------------
create or replace function public.finalize_match_if_needed(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_alive_count integer;
  v_alive_teams integer;
  v_winner_user uuid;
  v_winner_team integer;
  v_duration_secs integer;
  v_should_finish boolean := false;
  v_player record;
begin
  select * into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    return jsonb_build_object('finished', false, 'reason', 'match_not_found');
  end if;

  if v_match.status in ('completed', 'aborted') then
    return jsonb_build_object(
      'finished', true,
      'alreadyCompleted', true,
      'winnerUserId', v_match.winner_user_id,
      'winnerTeam', v_match.winner_team
    );
  end if;

  select count(*), count(distinct team_number)
  into v_alive_count, v_alive_teams
  from public.match_players
  where match_id = p_match_id and is_alive = true;

  -- Solo: <= 1 alive player wins; Team modes: <= 1 alive team wins
  if v_match.game_mode = 'SOLO' or coalesce((v_match.settings ->> 'teamSize')::integer, 1) <= 1 then
    if v_alive_count <= 1 then
      v_should_finish := true;
    end if;
  else
    if v_alive_teams <= 1 then
      v_should_finish := true;
    end if;
  end if;

  -- Check match duration expiration
  if not v_should_finish then
    v_duration_secs := coalesce((v_match.settings ->> 'matchDurationSeconds')::integer, 1440);
    if now() >= v_match.started_at + make_interval(secs => v_duration_secs) then
      v_should_finish := true;
    end if;
  end if;

  if not v_should_finish then
    return jsonb_build_object('finished', false, 'aliveCount', v_alive_count, 'aliveTeams', v_alive_teams);
  end if;

  -- Pick winner: highest alive HP, then eliminations, then damage_dealt
  select user_id, team_number
  into v_winner_user, v_winner_team
  from public.match_players
  where match_id = p_match_id
  order by is_alive desc, hp desc, eliminations desc, damage_dealt desc, id asc
  limit 1;

  -- Assign placements to survivors (winner team gets placement 1)
  update public.match_players
  set placement = case
    when (v_match.game_mode = 'SOLO' or coalesce((v_match.settings ->> 'teamSize')::integer, 1) <= 1) and user_id = v_winner_user then 1
    when team_number = v_winner_team and is_alive then 1
    else coalesce(placement, 2)
  end
  where match_id = p_match_id and placement is null;

  update public.matches
  set status = 'completed',
      winner_user_id = v_winner_user,
      winner_team = v_winner_team,
      ended_at = now()
  where id = p_match_id;

  update public.rooms
  set status = 'completed'
  where id = v_match.room_id;

  -- Update player_statistics for every participant atomically
  for v_player in
    select * from public.match_players where match_id = p_match_id
  loop
    insert into public.player_statistics (user_id)
    values (v_player.user_id)
    on conflict (user_id) do nothing;

    update public.player_statistics
    set
      matches_played = matches_played + 1,
      wins = wins + case
        when v_player.team_number = v_winner_team and (
          v_match.game_mode <> 'SOLO' or v_player.user_id = v_winner_user
        ) then 1 else 0 end,
      eliminations = eliminations + v_player.eliminations,
      deaths = deaths + case when v_player.is_alive then 0 else 1 end,
      damage_dealt = damage_dealt + v_player.damage_dealt,
      total_survival_seconds = total_survival_seconds + greatest(
        0,
        floor(extract(epoch from (coalesce(v_player.eliminated_at, now()) - v_match.started_at)))::integer
      ),
      solo_wins = solo_wins + case when v_match.game_mode = 'SOLO' and v_player.user_id = v_winner_user then 1 else 0 end,
      duo_wins = duo_wins + case when v_match.game_mode = 'DUO' and v_player.team_number = v_winner_team then 1 else 0 end,
      squad_wins = squad_wins + case when v_match.game_mode = 'SQUAD' and v_player.team_number = v_winner_team then 1 else 0 end,
      custom_wins = custom_wins + case when v_match.game_mode = 'CUSTOM' and v_player.team_number = v_winner_team then 1 else 0 end
    where user_id = v_player.user_id;
  end loop;

  insert into public.match_events (match_id, seq, actor_id, event_type, payload)
  values (
    p_match_id,
    floor(extract(epoch from now()) * 1000)::bigint,
    null,
    'match_completed',
    jsonb_build_object('winnerUserId', v_winner_user, 'winnerTeam', v_winner_team)
  )
  on conflict do nothing;

  return jsonb_build_object(
    'finished', true,
    'winnerUserId', v_winner_user,
    'winnerTeam', v_winner_team
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Authoritative Shot & Hit Validation RPC
-- ----------------------------------------------------------------------------
create or replace function public.process_authoritative_shot(
  p_match_id uuid,
  p_actor_id uuid,
  p_seq bigint,
  p_target_id uuid,
  p_damage integer,
  p_fire_interval_ms integer,
  p_hit_confirmed boolean,
  p_origin jsonb,
  p_hit_point jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_actor public.match_players%rowtype;
  v_target public.match_players%rowtype;
  v_friendly_fire boolean;
  v_new_hp integer;
  v_eliminated boolean := false;
  v_alive_remaining integer;
  v_final jsonb;
begin
  -- Lock match row first for deterministic lock ordering
  select * into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'MATCH_NOT_FOUND');
  end if;

  if v_match.status <> 'active' then
    return jsonb_build_object('ok', false, 'code', 'MATCH_NOT_ACTIVE');
  end if;

  -- Duplicate event guard (idempotency via unique (match_id, actor_id, seq))
  if exists (
    select 1 from public.match_events
    where match_id = p_match_id and actor_id = p_actor_id and seq = p_seq
  ) then
    return jsonb_build_object('ok', false, 'code', 'DUPLICATE_EVENT');
  end if;

  select * into v_actor
  from public.match_players
  where match_id = p_match_id and user_id = p_actor_id
  for update;

  if not found or not v_actor.is_alive then
    return jsonb_build_object('ok', false, 'code', 'ACTOR_NOT_ALIVE');
  end if;

  -- Complete pending reload if reload window elapsed
  if v_actor.is_reloading and v_actor.reload_ends_at is not null and now() >= v_actor.reload_ends_at then
    update public.match_players
    set is_reloading = false,
        reload_ends_at = null,
        ammo = max_ammo
    where id = v_actor.id
    returning * into v_actor;
  end if;

  if v_actor.is_reloading then
    return jsonb_build_object('ok', false, 'code', 'RELOADING');
  end if;

  if v_actor.ammo <= 0 then
    return jsonb_build_object('ok', false, 'code', 'OUT_OF_AMMO');
  end if;

  if v_actor.last_shot_at is not null
     and extract(epoch from (now() - v_actor.last_shot_at)) * 1000 < greatest(80, p_fire_interval_ms - 35) then
    return jsonb_build_object('ok', false, 'code', 'FIRE_RATE_EXCEEDED');
  end if;

  -- Deduct 1 ammo authoritatively
  update public.match_players
  set ammo = ammo - 1,
      last_shot_at = now()
  where id = v_actor.id
  returning * into v_actor;

  insert into public.match_events (match_id, seq, actor_id, target_id, event_type, payload)
  values (
    p_match_id,
    p_seq,
    p_actor_id,
    p_target_id,
    'shot_fired',
    jsonb_build_object('origin', p_origin, 'hitPoint', p_hit_point, 'ammoRemaining', v_actor.ammo)
  );

  if not p_hit_confirmed or p_target_id is null or p_target_id = p_actor_id then
    return jsonb_build_object(
      'ok', true,
      'hit', false,
      'ammoRemaining', v_actor.ammo,
      'eliminated', false
    );
  end if;

  select * into v_target
  from public.match_players
  where match_id = p_match_id and user_id = p_target_id
  for update;

  if not found or not v_target.is_alive then
    return jsonb_build_object(
      'ok', true,
      'hit', false,
      'ammoRemaining', v_actor.ammo,
      'reason', 'target_already_eliminated'
    );
  end if;

  v_friendly_fire := coalesce((v_match.settings ->> 'friendlyFire')::boolean, false);
  if not v_friendly_fire
     and coalesce((v_match.settings ->> 'teamSize')::integer, 1) > 1
     and v_target.team_number = v_actor.team_number then
    return jsonb_build_object(
      'ok', true,
      'hit', false,
      'blockedFriendlyFire', true,
      'ammoRemaining', v_actor.ammo
    );
  end if;

  v_new_hp := greatest(0, v_target.hp - greatest(1, p_damage));
  v_eliminated := (v_new_hp = 0);

  if v_eliminated then
    select count(*) into v_alive_remaining
    from public.match_players
    where match_id = p_match_id and is_alive = true;

    update public.match_players
    set hp = 0,
        is_alive = false,
        eliminated_at = now(),
        placement = v_alive_remaining
    where id = v_target.id;

    update public.match_players
    set eliminations = eliminations + 1,
        damage_dealt = damage_dealt + (v_target.hp - v_new_hp)
    where id = v_actor.id;
  else
    update public.match_players
    set hp = v_new_hp
    where id = v_target.id;

    update public.match_players
    set damage_dealt = damage_dealt + (v_target.hp - v_new_hp)
    where id = v_actor.id;
  end if;

  v_final := public.finalize_match_if_needed(p_match_id);

  return jsonb_build_object(
    'ok', true,
    'hit', true,
    'damageApplied', (v_target.hp - v_new_hp),
    'targetHp', v_new_hp,
    'eliminated', v_eliminated,
    'ammoRemaining', v_actor.ammo,
    'matchFinalization', v_final
  );
end;
$$;
