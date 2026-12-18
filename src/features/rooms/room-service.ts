import { getServerEnv } from '@/config/env';
import { INVITATION_TTL_HOURS, ROOM_TTL_HOURS } from '@/constants/game';
import { resolveModeSettings } from '@/features/game-modes/registry';
import { buildRoomInviteUrl, generateQrDataUrl } from '@/lib/qr/qr-service';
import {
  createSignedInvitationToken,
  verifySignedInvitationToken,
} from '@/lib/security/invitation-token';
import {
  generateRoomCode,
  hashRoomPassword,
  verifyRoomPassword,
} from '@/lib/security/password';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import type {
  CustomModeSettings,
  GameModeId,
  RoomMemberInfo,
  RoomSummary,
} from '@/types/game';

export class RoomServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: string
  ) {
    super(message);
    this.name = 'RoomServiceError';
  }
}

function mapRoomSummary(row: Record<string, unknown>): RoomSummary {
  return {
    id: String(row.id),
    roomCode: String(row.room_code),
    hostId: String(row.host_id),
    gameMode: row.game_mode as GameModeId,
    status: row.status as RoomSummary['status'],
    maxPlayers: Number(row.max_players),
    settings: row.settings as CustomModeSettings,
    playAreaWidth: Number(row.play_area_width),
    playAreaDepth: Number(row.play_area_depth),
    arenaCenterLat:
      row.arena_center_lat !== null && row.arena_center_lat !== undefined
        ? Number(row.arena_center_lat)
        : null,
    arenaCenterLng:
      row.arena_center_lng !== null && row.arena_center_lng !== undefined
        ? Number(row.arena_center_lng)
        : null,
    arenaRadiusMeters: Number(row.arena_radius_meters ?? 80),
    expiresAt: String(row.expires_at),
    createdAt: String(row.created_at),
  };
}

async function ensureProfileExists(userId: string) {
  const admin = getSupabaseAdminClient();
  const { data: existing } = await admin
    .from('profiles')
    .select('id')
    .eq('id', userId)
    .maybeSingle();

  if (existing) return;

  const suffix = userId.replace(/-/g, '').slice(0, 8);
  await admin.from('profiles').insert({
    id: userId,
    username: `agent_${suffix}`,
    display_name: `Agent ${suffix.toUpperCase()}`,
    avatar_id: 'cyber-vanguard',
    avatar_color: '#22d3ee',
  });
}

export async function createPrivateRoom(input: {
  hostId: string;
  gameMode: GameModeId;
  password: string;
  requiresPasswordOnQr: boolean;
  arenaCenterLat?: number;
  arenaCenterLng?: number;
  arenaRadiusMeters?: number;
  zoneShrinkIntervalSeconds?: number;
  customSettings?: Partial<CustomModeSettings>;
}) {
  const admin = getSupabaseAdminClient();
  const { appUrl, invitationSigningSecret } = getServerEnv();

  await ensureProfileExists(input.hostId);

  // Proactively expire stale rooms before allocating a new code
  await admin.rpc('cleanup_expired_rooms');

  const resolvedRadius =
    input.arenaRadiusMeters ?? input.customSettings?.arenaRadiusMeters ?? 80;
  const settings = resolveModeSettings(input.gameMode, {
    ...input.customSettings,
    arenaCenterLat: input.arenaCenterLat ?? input.customSettings?.arenaCenterLat,
    arenaCenterLng: input.arenaCenterLng ?? input.customSettings?.arenaCenterLng,
    arenaRadiusMeters: resolvedRadius,
    playAreaSizeMeters: resolvedRadius * 2,
    ...(input.zoneShrinkIntervalSeconds
      ? { zoneShrinkIntervalSeconds: input.zoneShrinkIntervalSeconds }
      : {}),
  });
  const passwordHash = await hashRoomPassword(input.password);
  const expiresAt = new Date(
    Date.now() + ROOM_TTL_HOURS * 60 * 60 * 1000
  ).toISOString();

  let roomRow: Record<string, unknown> | null = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const roomCode = generateRoomCode(6);
    const { data, error } = await admin
      .from('rooms')
      .insert({
        room_code: roomCode,
        host_id: input.hostId,
        game_mode: input.gameMode,
        status: 'waiting',
        max_players: settings.maxPlayers,
        settings,
        play_area_width: settings.playAreaSizeMeters,
        play_area_depth: settings.playAreaSizeMeters,
        arena_center_lat: settings.arenaCenterLat ?? null,
        arena_center_lng: settings.arenaCenterLng ?? null,
        arena_radius_meters: settings.arenaRadiusMeters ?? 80,
        expires_at: expiresAt,
      })
      .select('*')
      .single();

    if (!error && data) {
      roomRow = data as Record<string, unknown>;
      break;
    }
    if (error?.code !== '23505') {
      throw new RoomServiceError(
        error?.message ?? 'Failed to create room',
        500,
        'ROOM_CREATE_FAILED'
      );
    }
  }

  if (!roomRow) {
    throw new RoomServiceError(
      'Unable to allocate a unique room code. Please retry.',
      503,
      'ROOM_CODE_COLLISION'
    );
  }

  const roomId = String(roomRow.id);
  const roomCode = String(roomRow.room_code);

  const { error: secretErr } = await admin.from('room_secrets').insert({
    room_id: roomId,
    password_hash: passwordHash,
  });

  if (secretErr) {
    await admin.from('rooms').delete().eq('id', roomId);
    throw new RoomServiceError(
      'Failed to secure room password.',
      500,
      'SECRET_STORE_FAILED'
    );
  }

  // Host automatically joins team 1 as ready
  const { error: memberErr } = await admin.from('room_members').insert({
    room_id: roomId,
    user_id: input.hostId,
    team_number: 1,
    is_ready: true,
    is_connected: true,
  });

  if (memberErr) {
    await admin.from('rooms').delete().eq('id', roomId);
    throw new RoomServiceError(
      'Failed to add host to room.',
      500,
      'HOST_JOIN_FAILED'
    );
  }

  const invite = await createRoomInvitationRecord({
    roomId,
    roomCode,
    hostId: input.hostId,
    requiresPassword: input.requiresPasswordOnQr,
    maxUses: settings.maxPlayers * 2,
    appUrl,
    signingSecret: invitationSigningSecret,
  });

  return {
    room: mapRoomSummary(roomRow),
    invitation: invite,
  };
}

async function createRoomInvitationRecord(params: {
  roomId: string;
  roomCode: string;
  hostId: string;
  requiresPassword: boolean;
  maxUses: number;
  appUrl: string;
  signingSecret: string;
}) {
  const admin = getSupabaseAdminClient();
  const tokenObj = createSignedInvitationToken(params.roomId, params.signingSecret);
  const expiresAt = new Date(
    Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000
  ).toISOString();

  const { data, error } = await admin
    .from('invitations')
    .insert({
      room_id: params.roomId,
      token_hash: tokenObj.tokenHash,
      created_by: params.hostId,
      requires_password: params.requiresPassword,
      max_uses: params.maxUses,
      expires_at: expiresAt,
    })
    .select('id, expires_at, requires_password, max_uses, uses_count')
    .single();

  if (error || !data) {
    throw new RoomServiceError(
      error?.message ?? 'Failed to create QR invitation',
      500,
      'INVITE_CREATE_FAILED'
    );
  }

  const inviteUrl = buildRoomInviteUrl(
    params.appUrl,
    tokenObj.signedToken,
    params.roomCode
  );
  const qrDataUrl = await generateQrDataUrl(inviteUrl);

  return {
    id: String(data.id),
    inviteUrl,
    qrDataUrl,
    signedToken: tokenObj.signedToken,
    requiresPassword: Boolean(data.requires_password),
    expiresAt: String(data.expires_at),
  };
}

export async function revokeAndRotateInvitation(roomId: string, hostId: string) {
  const admin = getSupabaseAdminClient();
  const { appUrl, invitationSigningSecret } = getServerEnv();

  const { data: room, error: roomErr } = await admin
    .from('rooms')
    .select('id, room_code, host_id, max_players, status')
    .eq('id', roomId)
    .single();

  if (roomErr || !room) {
    throw new RoomServiceError('Room not found.', 404, 'ROOM_NOT_FOUND');
  }
  if (room.host_id !== hostId) {
    throw new RoomServiceError(
      'Only the room host can revoke or rotate invitations.',
      403,
      'HOST_ONLY'
    );
  }
  if (room.status !== 'waiting') {
    throw new RoomServiceError(
      'Cannot rotate invitations after match start.',
      400,
      'ROOM_NOT_WAITING'
    );
  }

  const { data: latestInvite } = await admin
    .from('invitations')
    .select('requires_password')
    .eq('room_id', roomId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  await admin
    .from('invitations')
    .update({ revoked_at: new Date().toISOString() })
    .eq('room_id', roomId)
    .is('revoked_at', null);

  return createRoomInvitationRecord({
    roomId: String(room.id),
    roomCode: String(room.room_code),
    hostId,
    requiresPassword: latestInvite?.requires_password ?? true,
    maxUses: Number(room.max_players) * 2,
    appUrl,
    signingSecret: invitationSigningSecret,
  });
}

export async function validateInvitationTokenPreview(signedToken: string) {
  const admin = getSupabaseAdminClient();
  const { invitationSigningSecret } = getServerEnv();

  const parsed = verifySignedInvitationToken(signedToken, invitationSigningSecret);
  if (!parsed) {
    throw new RoomServiceError(
      'Invalid or tampered invitation link.',
      400,
      'INVALID_INVITATION_SIGNATURE'
    );
  }

  const { data: invite, error } = await admin
    .from('invitations')
    .select(
      `
      id,
      room_id,
      requires_password,
      max_uses,
      uses_count,
      revoked_at,
      expires_at,
      rooms!inner (
        id,
        room_code,
        host_id,
        game_mode,
        status,
        max_players,
        expires_at
      )
    `
    )
    .eq('token_hash', parsed.tokenHash)
    .maybeSingle();

  if (error || !invite) {
    throw new RoomServiceError('Invitation not found.', 404, 'INVITE_NOT_FOUND');
  }
  if (invite.revoked_at) {
    throw new RoomServiceError(
      'This invitation was revoked by the host.',
      410,
      'INVITE_REVOKED'
    );
  }
  if (new Date(invite.expires_at).getTime() <= Date.now()) {
    throw new RoomServiceError('This invitation has expired.', 410, 'INVITE_EXPIRED');
  }
  if (invite.uses_count >= invite.max_uses) {
    throw new RoomServiceError(
      'This invitation has reached its maximum uses.',
      410,
      'INVITE_EXHAUSTED'
    );
  }

  const room = invite.rooms as unknown as Record<string, unknown>;
  if (room.status !== 'waiting' || new Date(String(room.expires_at)).getTime() <= Date.now()) {
    throw new RoomServiceError(
      'This room is no longer accepting players.',
      409,
      'ROOM_UNAVAILABLE'
    );
  }

  const { count: currentPlayers } = await admin
    .from('room_members')
    .select('*', { count: 'exact', head: true })
    .eq('room_id', invite.room_id);

  const playerCount = currentPlayers ?? 0;
  if (playerCount >= Number(room.max_players)) {
    throw new RoomServiceError('This room is already full.', 409, 'ROOM_FULL');
  }

  const { data: hostProfile } = await admin
    .from('profiles')
    .select('username, display_name')
    .eq('id', String(room.host_id))
    .maybeSingle();

  return {
    valid: true,
    roomId: String(room.id),
    roomCode: String(room.room_code),
    gameMode: room.game_mode as GameModeId,
    requiresPassword: Boolean(invite.requires_password),
    currentPlayers: playerCount,
    maxPlayers: Number(room.max_players),
    hostUsername: hostProfile?.username ?? 'Host',
    expiresAt: String(invite.expires_at),
  };
}

async function assertNotEliminatedInActiveMatch(roomId: string, userId: string) {
  const admin = getSupabaseAdminClient();
  const { data: activeMatch } = await admin
    .from('matches')
    .select('id, status')
    .eq('room_id', roomId)
    .in('status', ['calibrating', 'active'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!activeMatch) return;

  const { data: mp } = await admin
    .from('match_players')
    .select('is_alive')
    .eq('match_id', activeMatch.id)
    .eq('user_id', userId)
    .maybeSingle();

  if (mp && !mp.is_alive) {
    throw new RoomServiceError(
      'You were eliminated in this match. You cannot enter the room until the match completes.',
      403,
      'ELIMINATED_LOCKED_OUT'
    );
  }
}

export async function joinPrivateRoom(input: {
  userId: string;
  roomCode?: string;
  invitationToken?: string;
  password?: string;
}) {
  const admin = getSupabaseAdminClient();
  const { invitationSigningSecret } = getServerEnv();

  await ensureProfileExists(input.userId);

  let targetRoomId: string | null = null;
  let inviteIdToIncrement: string | null = null;
  let bypassPasswordForQr = false;

  if (input.invitationToken) {
    const parsed = verifySignedInvitationToken(
      input.invitationToken,
      invitationSigningSecret
    );
    if (!parsed) {
      throw new RoomServiceError(
        'Invalid QR invitation signature.',
        400,
        'INVALID_INVITATION_SIGNATURE'
      );
    }

    const { data: invite } = await admin
      .from('invitations')
      .select('id, room_id, requires_password, max_uses, uses_count, revoked_at, expires_at')
      .eq('token_hash', parsed.tokenHash)
      .maybeSingle();

    if (!invite) {
      throw new RoomServiceError('Invitation not found.', 404, 'INVITE_NOT_FOUND');
    }
    if (invite.revoked_at) {
      throw new RoomServiceError('Invitation has been revoked.', 410, 'INVITE_REVOKED');
    }
    if (new Date(invite.expires_at).getTime() <= Date.now()) {
      throw new RoomServiceError('Invitation has expired.', 410, 'INVITE_EXPIRED');
    }
    if (invite.uses_count >= invite.max_uses) {
      throw new RoomServiceError('Invitation usage limit reached.', 410, 'INVITE_EXHAUSTED');
    }

    targetRoomId = String(invite.room_id);
    inviteIdToIncrement = String(invite.id);
    bypassPasswordForQr = !invite.requires_password;
  }

  let roomQuery = admin.from('rooms').select('*');
  if (targetRoomId) {
    roomQuery = roomQuery.eq('id', targetRoomId);
  } else if (input.roomCode) {
    roomQuery = roomQuery.eq('room_code', input.roomCode.toUpperCase());
  } else {
    throw new RoomServiceError(
      'Room code or invitation token is required.',
      400,
      'MISSING_JOIN_CREDENTIALS'
    );
  }

  const { data: room, error: roomErr } = await roomQuery.maybeSingle();
  if (roomErr || !room) {
    throw new RoomServiceError('Room not found.', 404, 'ROOM_NOT_FOUND');
  }

  const roomId = String(room.id);

  // Check existing membership first to handle reconnects cleanly without duplicate rows
  const { data: existingMember } = await admin
    .from('room_members')
    .select('id, team_number')
    .eq('room_id', roomId)
    .eq('user_id', input.userId)
    .maybeSingle();

  if (existingMember) {
    if (room.status === 'expired' || room.status === 'closed') {
      throw new RoomServiceError('This room is closed.', 410, 'ROOM_CLOSED');
    }
    if (room.status === 'in_game') {
      await assertNotEliminatedInActiveMatch(roomId, input.userId);
    }
    await admin
      .from('room_members')
      .update({ is_connected: true, last_seen_at: new Date().toISOString() })
      .eq('id', existingMember.id);

    return {
      room: mapRoomSummary(room as Record<string, unknown>),
      rejoined: true,
    };
  }

  if (room.status !== 'waiting') {
    throw new RoomServiceError(
      'Room is already in a match or no longer open.',
      409,
      'ROOM_NOT_JOINABLE'
    );
  }

  if (new Date(String(room.expires_at)).getTime() <= Date.now()) {
    await admin.from('rooms').update({ status: 'expired' }).eq('id', roomId);
    throw new RoomServiceError('This room has expired.', 410, 'ROOM_EXPIRED');
  }

  // Verify room password unless host generated passwordless QR invite
  if (!bypassPasswordForQr) {
    if (!input.password || input.password.trim().length === 0) {
      throw new RoomServiceError(
        'Room password is required to join.',
        401,
        'PASSWORD_REQUIRED'
      );
    }

    const { data: secret } = await admin
      .from('room_secrets')
      .select('password_hash')
      .eq('room_id', roomId)
      .single();

    if (!secret) {
      throw new RoomServiceError('Room security record missing.', 500, 'SECRET_MISSING');
    }

    const validPass = await verifyRoomPassword(input.password, secret.password_hash);
    if (!validPass) {
      throw new RoomServiceError('Incorrect room password.', 401, 'INVALID_PASSWORD');
    }
  }

  // Enforce room capacity
  const { data: members } = await admin
    .from('room_members')
    .select('user_id, team_number')
    .eq('room_id', roomId);

  const currentCount = members?.length ?? 0;
  if (currentCount >= Number(room.max_players)) {
    throw new RoomServiceError('Room is full.', 409, 'ROOM_FULL');
  }

  // Balance team assignment according to mode settings
  // For team modes (DUO/SQUAD/CUSTOM), spread initial players across opposing teams
  // (Team 1 vs Team 2) so a 2-player room never puts everyone on the same team!
  const settings = room.settings as CustomModeSettings;
  const teamSize = Math.max(1, settings.teamSize ?? 1);
  let assignedTeam = 1;

  if (teamSize === 1) {
    const usedTeams = new Set((members ?? []).map((m) => Number(m.team_number)));
    while (usedTeams.has(assignedTeam)) {
      assignedTeam++;
    }
  } else {
    const maxTeams = Math.max(2, Math.ceil(Number(room.max_players) / teamSize));
    const teamCounts = new Map<number, number>();
    for (let t = 1; t <= maxTeams; t++) {
      teamCounts.set(t, 0);
    }
    for (const m of members ?? []) {
      const t = Number(m.team_number);
      teamCounts.set(t, (teamCounts.get(t) ?? 0) + 1);
    }
    // Balance first across Team 1 & Team 2, then open Team 3+ once 1 & 2 reach teamSize
    const initialPool = Math.min(maxTeams, 2);
    let bestTeam = 1;
    let bestCount = Number.POSITIVE_INFINITY;
    for (let t = 1; t <= initialPool; t++) {
      const c = teamCounts.get(t) ?? 0;
      if (c < teamSize && c < bestCount) {
        bestCount = c;
        bestTeam = t;
      }
    }
    if (bestCount === Number.POSITIVE_INFINITY) {
      for (let t = 1; t <= maxTeams; t++) {
        const c = teamCounts.get(t) ?? 0;
        if (c < teamSize && c < bestCount) {
          bestCount = c;
          bestTeam = t;
        }
      }
    }
    assignedTeam = bestTeam;
  }

  const { error: insertErr } = await admin.from('room_members').insert({
    room_id: roomId,
    user_id: input.userId,
    team_number: assignedTeam,
    is_ready: false,
    is_connected: true,
  });

  if (insertErr) {
    // Handle unique violation if two requests raced for same user
    if (insertErr.code === '23505') {
      return {
        room: mapRoomSummary(room as Record<string, unknown>),
        rejoined: true,
      };
    }
    throw new RoomServiceError(insertErr.message, 500, 'JOIN_FAILED');
  }

  if (inviteIdToIncrement) {
    const { data: invRow } = await admin
      .from('invitations')
      .select('uses_count')
      .eq('id', inviteIdToIncrement)
      .single();
    if (invRow) {
      await admin
        .from('invitations')
        .update({ uses_count: Number(invRow.uses_count) + 1 })
        .eq('id', inviteIdToIncrement);
    }
  }

  return {
    room: mapRoomSummary(room as Record<string, unknown>),
    rejoined: false,
  };
}

export async function getRoomLobbyState(roomCode: string, requesterId: string) {
  const admin = getSupabaseAdminClient();
  const normalizedCode = roomCode.trim().toUpperCase();

  const { data: room, error } = await admin
    .from('rooms')
    .select('*')
    .eq('room_code', normalizedCode)
    .maybeSingle();

  if (error || !room) {
    throw new RoomServiceError('Room not found.', 404, 'ROOM_NOT_FOUND');
  }

  const { data: rawMembers } = await admin
    .from('room_members')
    .select(
      `
      id,
      room_id,
      user_id,
      team_number,
      is_ready,
      is_connected,
      joined_at,
      last_seen_at,
      profiles!inner (
        username,
        display_name,
        avatar_id,
        avatar_color
      )
    `
    )
    .eq('room_id', room.id)
    .order('joined_at', { ascending: true });

  const members: RoomMemberInfo[] = (rawMembers ?? []).map((row) => {
    const profile = row.profiles as unknown as Record<string, unknown>;
    return {
      id: String(row.id),
      roomId: String(row.room_id),
      userId: String(row.user_id),
      username: String(profile.username),
      displayName: String(profile.display_name),
      avatarId: String(profile.avatar_id),
      avatarColor: String(profile.avatar_color),
      teamNumber: Number(row.team_number),
      isReady: Boolean(row.is_ready),
      isConnected: Boolean(row.is_connected),
      isHost: String(row.user_id) === String(room.host_id),
      joinedAt: String(row.joined_at),
      lastSeenAt: String(row.last_seen_at),
    };
  });

  const isMember = members.some((m) => m.userId === requesterId);
  if (!isMember && room.host_id !== requesterId) {
    throw new RoomServiceError(
      'You are not a member of this private room.',
      403,
      'NOT_ROOM_MEMBER'
    );
  }

  const { data: activeMatch } = await admin
    .from('matches')
    .select('id, status')
    .eq('room_id', room.id)
    .in('status', ['calibrating', 'active'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (activeMatch) {
    await assertNotEliminatedInActiveMatch(String(room.id), requesterId);
  }

  const { data: activeInvite } = await admin
    .from('invitations')
    .select('id, expires_at, requires_password, uses_count, max_uses')
    .eq('room_id', room.id)
    .is('revoked_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  return {
    room: mapRoomSummary(room as Record<string, unknown>),
    members,
    activeMatchId: activeMatch?.id ?? null,
    activeInvitation: activeInvite
      ? {
          id: String(activeInvite.id),
          expiresAt: String(activeInvite.expires_at),
          requiresPassword: Boolean(activeInvite.requires_password),
          usesCount: Number(activeInvite.uses_count),
          maxUses: Number(activeInvite.max_uses),
        }
      : null,
  };
}

export async function switchRoomMemberTeam(
  roomId: string,
  userId: string,
  targetTeam: number
) {
  const admin = getSupabaseAdminClient();
  const { data: room } = await admin
    .from('rooms')
    .select('id, status, max_players, settings')
    .eq('id', roomId)
    .maybeSingle();

  if (!room) {
    throw new RoomServiceError('Room not found.', 404, 'ROOM_NOT_FOUND');
  }
  if (room.status !== 'waiting') {
    throw new RoomServiceError(
      'Teams cannot be changed after match start.',
      409,
      'ROOM_NOT_WAITING'
    );
  }

  const settings = room.settings as CustomModeSettings;
  const teamSize = Math.max(1, settings.teamSize ?? 1);
  const maxTeams = Math.max(2, Math.ceil(Number(room.max_players) / teamSize));

  if (teamSize <= 1) {
    throw new RoomServiceError(
      'Team switching is only available in Duo, Squad, or Team Custom modes.',
      400,
      'SOLO_MODE_NO_TEAMS'
    );
  }
  if (targetTeam < 1 || targetTeam > maxTeams) {
    throw new RoomServiceError('Invalid team number.', 400, 'INVALID_TEAM');
  }

  const { count } = await admin
    .from('room_members')
    .select('*', { count: 'exact', head: true })
    .eq('room_id', roomId)
    .eq('team_number', targetTeam)
    .neq('user_id', userId);

  if ((count ?? 0) >= teamSize) {
    throw new RoomServiceError(
      `Team ${targetTeam} is already full (max ${teamSize} players).`,
      409,
      'TEAM_FULL'
    );
  }

  const { data: updated, error } = await admin
    .from('room_members')
    .update({ team_number: targetTeam })
    .eq('room_id', roomId)
    .eq('user_id', userId)
    .select('team_number')
    .maybeSingle();

  if (error || !updated) {
    throw new RoomServiceError('Room membership not found.', 404, 'NOT_MEMBER');
  }

  return { teamNumber: Number(updated.team_number) };
}
