import { DEFAULT_WEAPON } from '@/constants/game';
import { localMetersToGeo } from '@/features/ar-engine/geo';
import { buildZoneStagesForSettings } from '@/features/game-modes/base-mode';
import { validateVirtualHit } from '@/features/combat/hit-validation';
import { computeZoneStateAt, isPositionInsideSafeZone } from '@/features/safe-zone/zone-engine';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import type {
  CustomModeSettings,
  GameModeId,
  MatchPlayerState,
  MatchStateSnapshot,
  Vector3Tuple,
  ZoneStageConfig,
} from '@/types/game';

export class MatchServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: string
  ) {
    super(message);
    this.name = 'MatchServiceError';
  }
}

export async function startMatchFromRoom(roomId: string, requesterId: string) {
  const admin = getSupabaseAdminClient();

  const { data: room, error: roomErr } = await admin
    .from('rooms')
    .select('*')
    .eq('id', roomId)
    .single();

  if (roomErr || !room) {
    throw new MatchServiceError('Room not found.', 404, 'ROOM_NOT_FOUND');
  }
  if (room.host_id !== requesterId) {
    throw new MatchServiceError(
      'Only the room host can start the match.',
      403,
      'HOST_ONLY'
    );
  }
  if (room.status !== 'waiting') {
    throw new MatchServiceError(
      'Room is not in waiting status.',
      409,
      'ROOM_NOT_WAITING'
    );
  }

  const { data: members } = await admin
    .from('room_members')
    .select('user_id, team_number, is_ready, is_connected')
    .eq('room_id', roomId)
    .order('joined_at', { ascending: true });

  if (!members || members.length < 2) {
    throw new MatchServiceError(
      'At least 2 players must join before starting an online match.',
      400,
      'INSUFFICIENT_PLAYERS'
    );
  }

  const unreadyNonHost = members.filter(
    (m) => m.user_id !== room.host_id && !m.is_ready
  );
  if (unreadyNonHost.length > 0) {
    throw new MatchServiceError(
      'All players must mark Ready before starting the match.',
      400,
      'PLAYERS_NOT_READY'
    );
  }

  const settings = room.settings as CustomModeSettings;
  if (settings.teamSize > 1) {
    const distinctTeams = new Set(members.map((m) => m.team_number));
    if (distinctTeams.size < 2) {
      throw new MatchServiceError(
        'Team matches require players on at least 2 opposing teams. Switch one player to Team 2 before starting.',
        400,
        'SINGLE_TEAM_CANNOT_START'
      );
    }
  }

  const zoneConfig = buildZoneStagesForSettings(settings);
  const startedAt = new Date().toISOString();

  await admin.from('rooms').update({ status: 'in_game' }).eq('id', roomId);

  const { data: match, error: matchErr } = await admin
    .from('matches')
    .insert({
      room_id: roomId,
      game_mode: room.game_mode as GameModeId,
      status: settings.requireCalibration ? 'calibrating' : 'active',
      settings,
      zone_config: zoneConfig,
      zone_center_x: 0,
      zone_center_z: 0,
      arena_center_lat: room.arena_center_lat ?? settings.arenaCenterLat ?? null,
      arena_center_lng: room.arena_center_lng ?? settings.arenaCenterLng ?? null,
      arena_radius_meters:
        room.arena_radius_meters ?? settings.arenaRadiusMeters ?? 80,
      started_at: startedAt,
      last_zone_tick_at: startedAt,
    })
    .select('*')
    .single();

  if (matchErr || !match) {
    await admin.from('rooms').update({ status: 'waiting' }).eq('id', roomId);
    throw new MatchServiceError(
      matchErr?.message ?? 'Failed to initialize match.',
      500,
      'MATCH_CREATE_FAILED'
    );
  }

  const spawnRadius = Math.min(18, Math.max(4, settings.playAreaSizeMeters * 0.15));
  const originLat =
    room.arena_center_lat !== null && room.arena_center_lat !== undefined
      ? Number(room.arena_center_lat)
      : null;
  const originLng =
    room.arena_center_lng !== null && room.arena_center_lng !== undefined
      ? Number(room.arena_center_lng)
      : null;

  const playerInserts = members.map((member, index) => {
    const angle = (index / members.length) * Math.PI * 2;
    const px = Number((Math.cos(angle) * spawnRadius).toFixed(2));
    const pz = Number((Math.sin(angle) * spawnRadius).toFixed(2));
    const geo =
      originLat !== null && originLng !== null
        ? localMetersToGeo(px, pz, originLat, originLng)
        : null;
    return {
      match_id: match.id,
      user_id: member.user_id,
      team_number: member.team_number,
      hp: settings.startingHp,
      max_hp: settings.startingHp,
      ammo: DEFAULT_WEAPON.magazineSize,
      max_ammo: DEFAULT_WEAPON.magazineSize,
      is_reloading: false,
      is_alive: true,
      pos_x: px,
      pos_y: 0,
      pos_z: pz,
      yaw: Number((angle + Math.PI).toFixed(3)),
      lat: geo?.lat ?? null,
      lng: geo?.lng ?? null,
      heading_deg: 0,
      calibrated: !settings.requireCalibration,
    };
  });

  const { error: mpErr } = await admin.from('match_players').insert(playerInserts);
  if (mpErr) {
    throw new MatchServiceError(mpErr.message, 500, 'MATCH_PLAYERS_INIT_FAILED');
  }

  await admin.from('match_events').insert({
    match_id: match.id,
    seq: Date.now(),
    actor_id: null,
    event_type: 'match_start',
    payload: {
      gameMode: room.game_mode,
      playerCount: members.length,
    },
  });

  return { matchId: String(match.id) };
}

export async function getMatchSnapshot(
  matchId: string,
  requesterId: string
): Promise<MatchStateSnapshot> {
  const admin = getSupabaseAdminClient();

  const { data: match, error: matchErr } = await admin
    .from('matches')
    .select('*')
    .eq('id', matchId)
    .maybeSingle();

  if (matchErr || !match) {
    throw new MatchServiceError('Match not found.', 404, 'MATCH_NOT_FOUND');
  }

  const { data: rawPlayers } = await admin
    .from('match_players')
    .select(
      `
      *,
      profiles!inner (
        username,
        display_name,
        avatar_id,
        avatar_color
      )
    `
    )
    .eq('match_id', matchId)
    .order('team_number', { ascending: true });

  const players: MatchPlayerState[] = (rawPlayers ?? []).map((row) => {
    const profile = row.profiles as unknown as Record<string, unknown>;
    return {
      id: String(row.id),
      matchId: String(row.match_id),
      userId: String(row.user_id),
      username: String(profile.username),
      displayName: String(profile.display_name),
      avatarId: String(profile.avatar_id),
      avatarColor: String(profile.avatar_color),
      teamNumber: Number(row.team_number),
      hp: Number(row.hp),
      maxHp: Number(row.max_hp),
      ammo: Number(row.ammo),
      maxAmmo: Number(row.max_ammo),
      isReloading: Boolean(row.is_reloading),
      reloadEndsAt: row.reload_ends_at ? String(row.reload_ends_at) : null,
      isAlive: Boolean(row.is_alive),
      eliminations: Number(row.eliminations),
      damageDealt: Number(row.damage_dealt),
      placement: row.placement !== null ? Number(row.placement) : null,
      posX: Number(row.pos_x),
      posY: Number(row.pos_y),
      posZ: Number(row.pos_z),
      yaw: Number(row.yaw),
      lat:
        row.lat !== null && row.lat !== undefined ? Number(row.lat) : null,
      lng:
        row.lng !== null && row.lng !== undefined ? Number(row.lng) : null,
      headingDeg: Number(row.heading_deg ?? 0),
      gpsAccuracyM:
        row.gps_accuracy_m !== null && row.gps_accuracy_m !== undefined
          ? Number(row.gps_accuracy_m)
          : null,
      calibrated: Boolean(row.calibrated),
      disconnectedAt: row.disconnected_at ? String(row.disconnected_at) : null,
      eliminatedAt: row.eliminated_at ? String(row.eliminated_at) : null,
    };
  });

  if (!players.some((p) => p.userId === requesterId)) {
    throw new MatchServiceError(
      'You are not a participant in this match.',
      403,
      'NOT_MATCH_PARTICIPANT'
    );
  }

  const { data: roomRow } = await admin
    .from('rooms')
    .select('room_code, host_id')
    .eq('id', match.room_id)
    .maybeSingle();

  return {
    id: String(match.id),
    roomId: String(match.room_id),
    roomCode: String(roomRow?.room_code ?? ''),
    hostId: String(roomRow?.host_id ?? ''),
    gameMode: match.game_mode as GameModeId,
    status: match.status as MatchStateSnapshot['status'],
    settings: match.settings as CustomModeSettings,
    zoneConfig: match.zone_config as ZoneStageConfig[],
    zoneCenter: {
      x: Number(match.zone_center_x),
      z: Number(match.zone_center_z),
    },
    arenaCenterLat:
      match.arena_center_lat !== null && match.arena_center_lat !== undefined
        ? Number(match.arena_center_lat)
        : null,
    arenaCenterLng:
      match.arena_center_lng !== null && match.arena_center_lng !== undefined
        ? Number(match.arena_center_lng)
        : null,
    arenaRadiusMeters: Number(match.arena_radius_meters ?? 80),
    startedAt: String(match.started_at),
    endedAt: match.ended_at ? String(match.ended_at) : null,
    winnerUserId: match.winner_user_id ? String(match.winner_user_id) : null,
    winnerTeam: match.winner_team !== null ? Number(match.winner_team) : null,
    players,
    serverTimeMs: Date.now(),
  };
}

export async function processAuthoritativeFire(input: {
  matchId: string;
  actorId: string;
  seq: number;
  targetId: string | null;
  origin: Vector3Tuple;
  direction: Vector3Tuple;
  clientHitPoint: Vector3Tuple | null;
  visionDetected?: boolean;
}) {
  const admin = getSupabaseAdminClient();

  const { data: match } = await admin
    .from('matches')
    .select('id, status, settings')
    .eq('id', input.matchId)
    .maybeSingle();

  if (!match) {
    throw new MatchServiceError('Match not found.', 404, 'MATCH_NOT_FOUND');
  }
  if (match.status === 'calibrating') {
    await admin
      .from('matches')
      .update({ status: 'active' })
      .eq('id', input.matchId)
      .eq('status', 'calibrating');
  } else if (match.status !== 'active') {
    throw new MatchServiceError('Match is no longer active.', 409, 'MATCH_NOT_ACTIVE');
  }

  const settings = match.settings as CustomModeSettings;
  let serverHitConfirmed = false;
  let resolvedHitPoint: Vector3Tuple = input.clientHitPoint ?? input.origin;

  if (input.targetId) {
    const { data: targetRow } = await admin
      .from('match_players')
      .select('user_id, is_alive, pos_x, pos_y, pos_z')
      .eq('match_id', input.matchId)
      .eq('user_id', input.targetId)
      .maybeSingle();

    if (targetRow && targetRow.is_alive) {
      const validation = validateVirtualHit({
        origin: input.origin,
        direction: input.direction,
        targetPosition: {
          x: Number(targetRow.pos_x),
          y: Number(targetRow.pos_y),
          z: Number(targetRow.pos_z),
        },
        maxRangeMeters: DEFAULT_WEAPON.maxRangeMeters,
        hitRadiusMeters: DEFAULT_WEAPON.hitRadiusMeters,
        playAreaSizeMeters: settings.playAreaSizeMeters,
        visionDetected: input.visionDetected,
      });

      serverHitConfirmed = validation.isHit;
      resolvedHitPoint = validation.closestPointToRay;
    }
  }

  const { data: rpcResult, error: rpcErr } = await admin.rpc(
    'process_authoritative_shot',
    {
      p_match_id: input.matchId,
      p_actor_id: input.actorId,
      p_seq: input.seq,
      p_target_id: input.targetId,
      p_damage: settings.weaponDamage ?? DEFAULT_WEAPON.damage,
      p_fire_interval_ms: DEFAULT_WEAPON.fireIntervalMs,
      p_hit_confirmed: serverHitConfirmed,
      p_origin: input.origin,
      p_hit_point: resolvedHitPoint,
    }
  );

  if (rpcErr) {
    throw new MatchServiceError(rpcErr.message, 500, 'SHOT_RPC_FAILED');
  }

  return {
    ...(rpcResult as Record<string, unknown>),
    hitPoint: resolvedHitPoint,
    damageConfigured: settings.weaponDamage ?? DEFAULT_WEAPON.damage,
  };
}

export async function processAuthoritativeZoneTick(
  matchId: string,
  requesterId: string
) {
  const admin = getSupabaseAdminClient();

  const { data: match } = await admin
    .from('matches')
    .select('*')
    .eq('id', matchId)
    .maybeSingle();

  if (!match) {
    throw new MatchServiceError('Match not found.', 404, 'MATCH_NOT_FOUND');
  }

  const { data: caller } = await admin
    .from('match_players')
    .select('id')
    .eq('match_id', matchId)
    .eq('user_id', requesterId)
    .maybeSingle();

  if (!caller) {
    throw new MatchServiceError('Forbidden', 403, 'NOT_MATCH_PARTICIPANT');
  }

  if (match.status !== 'active') {
    return { skipped: true, status: match.status, serverTimeMs: Date.now() };
  }

  const nowMs = Date.now();
  const lastTickMs = new Date(String(match.last_zone_tick_at)).getTime();
  const elapsedSinceLastTickSec = (nowMs - lastTickMs) / 1000;

  // Enforce global 1-second server tick rate regardless of how many clients poll
  if (elapsedSinceLastTickSec < 0.95) {
    return { skipped: true, status: match.status, serverTimeMs: nowMs };
  }

  // Atomic optimistic guard on last_zone_tick_at so concurrent ticks don't double-damage
  const newTickIso = new Date(nowMs).toISOString();
  const { data: claimed } = await admin
    .from('matches')
    .update({ last_zone_tick_at: newTickIso })
    .eq('id', matchId)
    .eq('last_zone_tick_at', match.last_zone_tick_at)
    .select('id')
    .maybeSingle();

  if (!claimed) {
    return { skipped: true, status: match.status, serverTimeMs: nowMs };
  }

  const settings = match.settings as CustomModeSettings;
  const zoneConfig = match.zone_config as ZoneStageConfig[];
  const originGeo =
    match.arena_center_lat !== null &&
    match.arena_center_lat !== undefined &&
    match.arena_center_lng !== null &&
    match.arena_center_lng !== undefined
      ? {
          lat: Number(match.arena_center_lat),
          lng: Number(match.arena_center_lng),
        }
      : null;

  const zoneState = computeZoneStateAt(
    nowMs,
    new Date(String(match.started_at)).getTime(),
    { x: Number(match.zone_center_x), z: Number(match.zone_center_z) },
    zoneConfig,
    settings.playAreaSizeMeters,
    originGeo
  );

  const ticksToApply = Math.min(3, Math.max(1, Math.floor(elapsedSinceLastTickSec)));
  const zoneDamage = zoneState.damagePerSecond * ticksToApply;

  const { data: alivePlayers } = await admin
    .from('match_players')
    .select('id, user_id, hp, ammo, max_ammo, is_reloading, reload_ends_at, pos_x, pos_z, is_alive, calibrated, last_pose_at, disconnected_at')
    .eq('match_id', matchId)
    .eq('is_alive', true);

  let remainingAlive = alivePlayers?.length ?? 0;
  const zoneDamagedPlayers: Array<{
    userId: string;
    hp: number;
    isAlive: boolean;
    damageApplied: number;
  }> = [];

  for (const player of alivePlayers ?? []) {
    // Complete expired reloads cleanly on server tick
    if (
      player.is_reloading &&
      player.reload_ends_at &&
      nowMs >= new Date(String(player.reload_ends_at)).getTime()
    ) {
      await admin
        .from('match_players')
        .update({
          is_reloading: false,
          reload_ends_at: null,
          ammo: player.max_ammo,
        })
        .eq('id', player.id);
    }

    // Detect stale disconnected players (no pose heartbeat > 30s)
    if (
      player.last_pose_at &&
      !player.disconnected_at &&
      nowMs - new Date(String(player.last_pose_at)).getTime() > 30_000
    ) {
      await admin
        .from('match_players')
        .update({ disconnected_at: newTickIso })
        .eq('id', player.id);
    }

    // Check safe-zone containment only for calibrated active players
    if (!player.calibrated) {
      continue;
    }
    const inside = isPositionInsideSafeZone(
      Number(player.pos_x),
      Number(player.pos_z),
      zoneState
    );
    if (!inside) {
      const nextHp = Math.max(0, Number(player.hp) - zoneDamage);
      const damageApplied = Math.max(0, Number(player.hp) - nextHp);
      if (nextHp === 0) {
        await admin
          .from('match_players')
          .update({
            hp: 0,
            is_alive: false,
            eliminated_at: newTickIso,
            placement: remainingAlive,
          })
          .eq('id', player.id);
        remainingAlive = Math.max(1, remainingAlive - 1);
      } else {
        await admin.from('match_players').update({ hp: nextHp }).eq('id', player.id);
      }
      zoneDamagedPlayers.push({
        userId: String(player.user_id),
        hp: nextHp,
        isAlive: nextHp > 0,
        damageApplied,
      });
    }
  }

  const { data: finalization } = await admin.rpc('finalize_match_if_needed', {
    p_match_id: matchId,
  });

  return {
    skipped: false,
    serverTimeMs: nowMs,
    zoneState,
    zoneDamaged: zoneDamagedPlayers.length > 0,
    damagedPlayers: zoneDamagedPlayers,
    finalization,
  };
}
