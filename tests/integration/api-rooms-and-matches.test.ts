import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory Supabase Admin Mock for realistic end-to-end API route integration tests
type Row = Record<string, unknown>;

type MockTable =
  | 'profiles'
  | 'rooms'
  | 'room_secrets'
  | 'room_members'
  | 'invitations'
  | 'matches'
  | 'match_players'
  | 'match_events';

function createStatefulSupabaseMock() {
  const db: Record<MockTable, Row[]> = {
    profiles: [
      { id: '11111111-1111-4111-8111-111111111111', username: 'host_one', display_name: 'Host One', avatar_id: 'cyber-vanguard', avatar_color: '#22d3ee' },
      { id: '22222222-2222-4222-8222-222222222222', username: 'friend_two', display_name: 'Friend Two', avatar_id: 'solar-striker', avatar_color: '#f59e0b' },
      { id: '33333333-3333-4333-8333-333333333333', username: 'friend_three', display_name: 'Friend Three', avatar_id: 'nebula-phantom', avatar_color: '#a855f7' },
    ],
    rooms: [],
    room_secrets: [],
    room_members: [],
    invitations: [],
    matches: [],
    match_players: [],
    match_events: [],
  };

  let idCounter = 1;
  const nextUuid = () => `00000000-0000-4000-8000-${String(idCounter++).padStart(12, '0')}`;

  function attachProfile(table: string, row: Row): Row {
    if (table === 'room_members' || table === 'match_players') {
      const profile = db.profiles.find((p) => p.id === row.user_id);
      return { ...row, profiles: profile };
    }
    if (table === 'invitations') {
      const room = db.rooms.find((r) => r.id === row.room_id);
      return { ...row, rooms: room };
    }
    return row;
  }

  class QueryBuilder {
    private filters: Array<(row: Row) => boolean> = [];
    private pendingOp: 'select' | 'insert' | 'update' | 'delete' = 'select';
    private payload: Row | Row[] | null = null;
    private headOnly = false;
    private countExact = false;

    constructor(private table: MockTable) {}

    select(_cols = '*', opts?: { count?: string; head?: boolean }) {
      void _cols;
      if (opts?.head) this.headOnly = true;
      if (opts?.count === 'exact') this.countExact = true;
      return this;
    }
    insert(data: Row | Row[]) {
      this.pendingOp = 'insert';
      this.payload = data;
      return this;
    }
    update(data: Row) {
      this.pendingOp = 'update';
      this.payload = data;
      return this;
    }
    delete() {
      this.pendingOp = 'delete';
      return this;
    }
    eq(col: string, val: unknown) {
      this.filters.push((r) => r[col] === val);
      return this;
    }
    neq(col: string, val: unknown) {
      this.filters.push((r) => r[col] !== val);
      return this;
    }
    is(col: string, val: unknown) {
      this.filters.push((r) => (r[col] ?? null) === val);
      return this;
    }
    in(col: string, vals: unknown[]) {
      this.filters.push((r) => vals.includes(r[col]));
      return this;
    }
    order() {
      return this;
    }
    limit() {
      return this;
    }

    private execute() {
      const rows = db[this.table];
      if (this.pendingOp === 'insert') {
        const list = Array.isArray(this.payload) ? this.payload : [this.payload!];
        const inserted: Row[] = [];
        for (const item of list) {
          if (this.table === 'room_members') {
            const dup = rows.some(
              (r) => r.room_id === item.room_id && r.user_id === item.user_id
            );
            if (dup) {
              return { data: null, error: { code: '23505', message: 'Duplicate' }, count: null };
            }
          }
          const created: Row = {
            id: item.id ?? nextUuid(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            joined_at: new Date().toISOString(),
            last_seen_at: new Date().toISOString(),
            uses_count: 0,
            eliminations: 0,
            damage_dealt: 0,
            ...item,
          };
          rows.push(created);
          inserted.push(created);
        }
        return { data: inserted, error: null, count: inserted.length };
      }

      const matched = rows.filter((r) => this.filters.every((fn) => fn(r)));

      if (this.pendingOp === 'update') {
        for (const m of matched) {
          Object.assign(m, this.payload);
        }
        return { data: matched, error: null, count: matched.length };
      }

      if (this.pendingOp === 'delete') {
        db[this.table] = rows.filter((r) => !this.filters.every((fn) => fn(r)));
        return { data: matched, error: null, count: matched.length };
      }

      return {
        data: this.headOnly ? null : matched.map((r) => attachProfile(this.table, r)),
        error: null,
        count: this.countExact ? matched.length : null,
      };
    }

    async single() {
      const res = this.execute();
      if (res.error) return { data: null, error: res.error };
      const first = res.data?.[0] ?? null;
      return {
        data: first,
        error: first ? null : { message: 'Not found' },
      };
    }

    async maybeSingle() {
      const res = this.execute();
      return { data: res.data?.[0] ?? null, error: res.error };
    }

    then<TResult1 = unknown, TResult2 = never>(
      onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
    ) {
      return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
    }
  }

  return {
    db,
    client: {
      from: (table: MockTable) => new QueryBuilder(table),
      rpc: async (fn: string, args?: Record<string, unknown>) => {
        if (fn === 'cleanup_expired_rooms') {
          return { data: 0, error: null };
        }
        if (fn === 'process_authoritative_shot') {
          const matchId = args?.p_match_id;
          const actorId = args?.p_actor_id;
          const targetId = args?.p_target_id;
          const damage = Number(args?.p_damage ?? 25);
          const hit = Boolean(args?.p_hit_confirmed);
          const actor = db.match_players.find(
            (p) => p.match_id === matchId && p.user_id === actorId
          );
          if (!actor) return { data: { ok: false, code: 'ACTOR_NOT_ALIVE' }, error: null };
          actor.ammo = Number(actor.ammo) - 1;
          if (!hit || !targetId) {
            return {
              data: { ok: true, hit: false, ammoRemaining: actor.ammo, eliminated: false },
              error: null,
            };
          }
          const target = db.match_players.find(
            (p) => p.match_id === matchId && p.user_id === targetId
          );
          if (!target) return { data: { ok: true, hit: false }, error: null };
          target.hp = Math.max(0, Number(target.hp) - damage);
          if (target.hp === 0) target.is_alive = false;
          return {
            data: {
              ok: true,
              hit: true,
              damageApplied: damage,
              targetHp: target.hp,
              eliminated: target.hp === 0,
              ammoRemaining: actor.ammo,
            },
            error: null,
          };
        }
        if (fn === 'finalize_match_if_needed') {
          return { data: { finished: false }, error: null };
        }
        return { data: null, error: null };
      },
    },
  };
}

let currentUserMock: { id: string } | null = null;
let mockState = createStatefulSupabaseMock();

vi.mock('@/config/env', () => ({
  getPublicEnv: () => ({
    supabaseUrl: 'https://test.supabase.co',
    supabaseAnonKey: 'test-anon',
    appUrl: 'https://aether-test.vercel.app',
  }),
  isSupabaseConfigured: () => true,
  getServerEnv: () => ({
    supabaseUrl: 'https://test.supabase.co',
    supabaseAnonKey: 'test-anon',
    appUrl: 'https://aether-test.vercel.app',
    serviceRoleKey: 'test-service-role',
    invitationSigningSecret: '0123456789abcdef0123456789abcdef',
    cronSecret: 'cron-test',
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  getSupabaseAdminClient: () => mockState.client,
}));

vi.mock('@/lib/supabase/auth-guard', () => ({
  requireAuthenticatedUser: async () => currentUserMock,
}));

import { POST as revokeInvite } from '@/app/api/invitations/revoke/route';
import { POST as validateInvite } from '@/app/api/invitations/validate/route';
import { POST as fireShot } from '@/app/api/matches/[matchId]/fire/route';
import { POST as syncPose } from '@/app/api/matches/[matchId]/pose/route';
import { POST as tickMatch } from '@/app/api/matches/[matchId]/tick/route';
import { POST as joinRoom } from '@/app/api/rooms/join/route';
import { POST as rematchRoom } from '@/app/api/rooms/rematch/route';
import { POST as createRoom } from '@/app/api/rooms/route';
import { POST as startMatch } from '@/app/api/rooms/start/route';
import { POST as switchTeam } from '@/app/api/rooms/team/route';

describe('Rooms, QR Invites, Authorization & Combat API Integration', () => {
  beforeEach(() => {
    mockState = createStatefulSupabaseMock();
    currentUserMock = { id: '11111111-1111-4111-8111-111111111111' };
  });

  it('enforces auth, room password hashing, capacity, QR revocation, host start, and authoritative shots', async () => {
    // 1. Unauthenticated creation rejected
    currentUserMock = null;
    const unauthRes = await createRoom(
      new NextRequest('http://localhost/api/rooms', {
        method: 'POST',
        body: JSON.stringify({ gameMode: 'CUSTOM', password: 'alpha' }),
      })
    );
    expect(unauthRes.status).toBe(401);

    // 2. Host creates a 2-player max CUSTOM room
    currentUserMock = { id: '11111111-1111-4111-8111-111111111111' };
    const createRes = await createRoom(
      new NextRequest('http://localhost/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          gameMode: 'CUSTOM',
          password: 'CorrectPassword123',
          requiresPasswordOnQr: true,
          customSettings: { maxPlayers: 2, teamSize: 1, requireCalibration: false },
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.room.roomCode).toMatch(/^[A-Z0-9]{6}$/);
    expect(created.invitation.qrDataUrl).toContain('data:image/png;base64,');

    // Password is NEVER stored in plaintext
    expect(mockState.db.room_secrets[0]?.password_hash).not.toContain('CorrectPassword123');

    // 3. Validate QR invitation preview
    const previewRes = await validateInvite(
      new NextRequest('http://localhost/api/invitations/validate', {
        method: 'POST',
        body: JSON.stringify({ token: created.invitation.signedToken }),
      })
    );
    expect(previewRes.status).toBe(200);
    const preview = await previewRes.json();
    expect(preview.valid).toBe(true);
    expect(preview.requiresPassword).toBe(true);

    // 4. Friend 2 enters wrong password -> rejected 401
    currentUserMock = { id: '22222222-2222-4222-8222-222222222222' };
    const wrongPassRes = await joinRoom(
      new NextRequest('http://localhost/api/rooms/join', {
        method: 'POST',
        body: JSON.stringify({
          roomCode: created.room.roomCode,
          password: 'WrongPassword',
        }),
      })
    );
    expect(wrongPassRes.status).toBe(401);

    // 5. Friend 2 joins via QR token + correct password -> 200; re-joining idempotently prevents duplicates
    const joinOkRes = await joinRoom(
      new NextRequest('http://localhost/api/rooms/join', {
        method: 'POST',
        body: JSON.stringify({
          invitationToken: created.invitation.signedToken,
          password: 'CorrectPassword123',
        }),
      })
    );
    expect(joinOkRes.status).toBe(200);

    const rejoinRes = await joinRoom(
      new NextRequest('http://localhost/api/rooms/join', {
        method: 'POST',
        body: JSON.stringify({
          roomCode: created.room.roomCode,
          password: 'CorrectPassword123',
        }),
      })
    );
    expect(rejoinRes.status).toBe(200);
    const rejoinJson = await rejoinRes.json();
    expect(rejoinJson.rejoined).toBe(true);
    expect(mockState.db.room_members).toHaveLength(2);

    // 6. Friend 2 marks ready in DB, Friend 3 tries joining full 2-player room -> 409 ROOM_FULL
    mockState.db.room_members[1]!.is_ready = true;
    currentUserMock = { id: '33333333-3333-4333-8333-333333333333' };
    const fullRes = await joinRoom(
      new NextRequest('http://localhost/api/rooms/join', {
        method: 'POST',
        body: JSON.stringify({
          roomCode: created.room.roomCode,
          password: 'CorrectPassword123',
        }),
      })
    );
    expect(fullRes.status).toBe(409);

    // 7. Non-host cannot start match (403) & cannot revoke QR (403)
    currentUserMock = { id: '22222222-2222-4222-8222-222222222222' };
    const nonHostStart = await startMatch(
      new NextRequest('http://localhost/api/rooms/start', {
        method: 'POST',
        body: JSON.stringify({ roomId: created.room.id }),
      })
    );
    expect(nonHostStart.status).toBe(403);

    // 8. Host revokes old QR -> old QR token now returns 410 INVITE_REVOKED
    currentUserMock = { id: '11111111-1111-4111-8111-111111111111' };
    const revokeRes = await revokeInvite(
      new NextRequest('http://localhost/api/invitations/revoke', {
        method: 'POST',
        body: JSON.stringify({ roomId: created.room.id }),
      })
    );
    expect(revokeRes.status).toBe(200);

    const oldValidateRes = await validateInvite(
      new NextRequest('http://localhost/api/invitations/validate', {
        method: 'POST',
        body: JSON.stringify({ token: created.invitation.signedToken }),
      })
    );
    expect(oldValidateRes.status).toBe(410);

    // 9. Host starts match -> 201
    const startRes = await startMatch(
      new NextRequest('http://localhost/api/rooms/start', {
        method: 'POST',
        body: JSON.stringify({ roomId: created.room.id }),
      })
    );
    expect(startRes.status).toBe(201);
    const { matchId } = await startRes.json();

    // 10. Server-authoritative shot from Host toward Friend 2's actual position -> Hit confirmed!
    const friendPlayer = mockState.db.match_players.find(
      (p) => p.user_id === '22222222-2222-4222-8222-222222222222'
    )!;
    const hostPlayer = mockState.db.match_players.find(
      (p) => p.user_id === '11111111-1111-4111-8111-111111111111'
    )!;

    const dirX = Number(friendPlayer.pos_x) - Number(hostPlayer.pos_x);
    const dirZ = Number(friendPlayer.pos_z) - Number(hostPlayer.pos_z);

    const fireRes = await fireShot(
      new NextRequest(`http://localhost/api/matches/${matchId}/fire`, {
        method: 'POST',
        body: JSON.stringify({
          seq: 1,
          targetId: '22222222-2222-4222-8222-222222222222',
          origin: {
            x: Number(hostPlayer.pos_x),
            y: 1.0,
            z: Number(hostPlayer.pos_z),
          },
          direction: { x: dirX, y: 0, z: dirZ },
          clientHitPoint: null,
          weaponId: 'pulse-carbine',
        }),
      }),
      { params: Promise.resolve({ matchId }) }
    );

    expect(fireRes.status).toBe(200);
    const shotData = await fireRes.json();
    expect(shotData.ok).toBe(true);
    expect(shotData.hit).toBe(true);
    expect(shotData.targetHp).toBe(75);

    // 11. Safe-zone tick damages calibrated player standing outside safe zone
    const matchRow = mockState.db.matches.find((m) => m.id === matchId)!;
    matchRow.last_zone_tick_at = new Date(Date.now() - 2500).toISOString();
    friendPlayer.pos_x = 120; // outside 80m outdoor radius safe zone
    const tickRes = await tickMatch(
      new NextRequest(`http://localhost/api/matches/${matchId}/tick`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ matchId }) }
    );
    expect(tickRes.status).toBe(200);
    const tickJson = await tickRes.json();
    expect(tickJson.skipped).toBe(false);
    expect(Number(friendPlayer.hp)).toBeLessThan(75);

    // 12. Eliminated player cannot re-enter room while match is active (403 ELIMINATED_LOCKED_OUT)
    friendPlayer.hp = 0;
    friendPlayer.is_alive = false;
    currentUserMock = { id: '22222222-2222-4222-8222-222222222222' };
    const eliminatedRejoinRes = await joinRoom(
      new NextRequest('http://localhost/api/rooms/join', {
        method: 'POST',
        body: JSON.stringify({
          roomCode: created.room.roomCode,
          password: 'CorrectPassword123',
        }),
      })
    );
    expect(eliminatedRejoinRes.status).toBe(403);
    const elimJson = await eliminatedRejoinRes.json();
    expect(elimJson.code).toBe('ELIMINATED_LOCKED_OUT');

    // 13. Non-host cannot trigger rematch (403)
    const nonHostRematchRes = await rematchRoom(
      new NextRequest('http://localhost/api/rooms/rematch', {
        method: 'POST',
        body: JSON.stringify({ roomId: created.room.id }),
      })
    );
    expect(nonHostRematchRes.status).toBe(403);

    // 14. Host rematch mid-match aborts active match and resets room back to waiting
    currentUserMock = { id: '11111111-1111-4111-8111-111111111111' };
    const rematchRes = await rematchRoom(
      new NextRequest('http://localhost/api/rooms/rematch', {
        method: 'POST',
        body: JSON.stringify({ roomId: created.room.id }),
      })
    );
    expect(rematchRes.status).toBe(200);
    const rematchJson = await rematchRes.json();
    expect(rematchJson.ok).toBe(true);
    expect(mockState.db.rooms[0]?.status).toBe('waiting');
    expect(matchRow.status).toBe('aborted');
  });

  it('balances 2-player DUO across Team 1 vs Team 2 and blocks starting single-team matches', async () => {
    currentUserMock = { id: '11111111-1111-4111-8111-111111111111' };
    const createRes = await createRoom(
      new NextRequest('http://localhost/api/rooms', {
        method: 'POST',
        body: JSON.stringify({ gameMode: 'DUO', password: 'DuoPassword1' }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();

    // Friend 2 joins DUO -> automatically placed on Team 2 (NOT Team 1!)
    currentUserMock = { id: '22222222-2222-4222-8222-222222222222' };
    const joinRes = await joinRoom(
      new NextRequest('http://localhost/api/rooms/join', {
        method: 'POST',
        body: JSON.stringify({
          roomCode: created.room.roomCode,
          password: 'DuoPassword1',
        }),
      })
    );
    expect(joinRes.status).toBe(200);
    expect(mockState.db.room_members.map((m) => m.team_number)).toEqual([1, 2]);

    // If Friend 2 switches onto Team 1 (making only 1 team), Host cannot start until 2 opposing teams exist
    mockState.db.room_members[1]!.is_ready = true;
    const switchSameRes = await switchTeam(
      new NextRequest('http://localhost/api/rooms/team', {
        method: 'POST',
        body: JSON.stringify({ roomId: created.room.id, teamNumber: 1 }),
      })
    );
    expect(switchSameRes.status).toBe(200);

    currentUserMock = { id: '11111111-1111-4111-8111-111111111111' };
    const singleTeamStart = await startMatch(
      new NextRequest('http://localhost/api/rooms/start', {
        method: 'POST',
        body: JSON.stringify({ roomId: created.room.id }),
      })
    );
    expect(singleTeamStart.status).toBe(400);

    // Friend 2 switches back to Team 2 -> match starts cleanly with 2 opposing teams
    currentUserMock = { id: '22222222-2222-4222-8222-222222222222' };
    await switchTeam(
      new NextRequest('http://localhost/api/rooms/team', {
        method: 'POST',
        body: JSON.stringify({ roomId: created.room.id, teamNumber: 2 }),
      })
    );

    currentUserMock = { id: '11111111-1111-4111-8111-111111111111' };
    const startOk = await startMatch(
      new NextRequest('http://localhost/api/rooms/start', {
        method: 'POST',
        body: JSON.stringify({ roomId: created.room.id }),
      })
    );
    expect(startOk.status).toBe(201);
    const { matchId } = await startOk.json();
    const mpTeams = mockState.db.match_players
      .filter((p) => p.match_id === matchId)
      .map((p) => p.team_number);
    expect(mpTeams).toEqual([1, 2]);
  });

  it('tracks players walking outside safe zone radius and applies authoritative tick HP loss', async () => {
    currentUserMock = { id: '11111111-1111-4111-8111-111111111111' };
    const createRes = await createRoom(
      new NextRequest('http://localhost/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          gameMode: 'SOLO',
          password: 'ZonePassword1',
          arenaRadiusMeters: 50,
          zoneShrinkIntervalSeconds: 30,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.room.settings.zoneShrinkIntervalSeconds).toBe(30);
    expect(created.room.arenaRadiusMeters).toBe(50);

    currentUserMock = { id: '22222222-2222-4222-8222-222222222222' };
    await joinRoom(
      new NextRequest('http://localhost/api/rooms/join', {
        method: 'POST',
        body: JSON.stringify({
          roomCode: created.room.roomCode,
          password: 'ZonePassword1',
        }),
      })
    );
    mockState.db.room_members[1]!.is_ready = true;

    currentUserMock = { id: '11111111-1111-4111-8111-111111111111' };
    const startRes = await startMatch(
      new NextRequest('http://localhost/api/rooms/start', {
        method: 'POST',
        body: JSON.stringify({ roomId: created.room.id }),
      })
    );
    expect(startRes.status).toBe(201);
    const { matchId } = await startRes.json();

    // Friend 2 physically walks outside the 50m safe-zone radius (x = 75m)
    currentUserMock = { id: '22222222-2222-4222-8222-222222222222' };
    const poseRes = await syncPose(
      new NextRequest(`http://localhost/api/matches/${matchId}/pose`, {
        method: 'POST',
        body: JSON.stringify({
          x: 75,
          y: 0,
          z: 0,
          yaw: 0,
          calibrated: true,
        }),
      }),
      { params: Promise.resolve({ matchId }) }
    );
    expect(poseRes.status).toBe(200);
    const poseJson = await poseRes.json();
    // Server MUST preserve position outside 50m boundary rather than clamping back inside
    expect(poseJson.clampedPosition.x).toBe(75);

    const matchRow = mockState.db.matches.find((m) => m.id === matchId)!;
    matchRow.last_zone_tick_at = new Date(Date.now() - 1600).toISOString();

    const tickRes = await tickMatch(
      new NextRequest(`http://localhost/api/matches/${matchId}/tick`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ matchId }) }
    );
    expect(tickRes.status).toBe(200);
    const tickJson = await tickRes.json();
    expect(tickJson.skipped).toBe(false);
    expect(tickJson.zoneDamaged).toBe(true);
    expect(tickJson.damagedPlayers).toHaveLength(1);
    expect(tickJson.damagedPlayers[0].userId).toBe(
      '22222222-2222-4222-8222-222222222222'
    );
    expect(tickJson.damagedPlayers[0].hp).toBeLessThan(100);
  });
});
