import { describe, expect, it } from 'vitest';
import { getGameModeManager, listGameModes } from '@/features/game-modes/registry';

describe('Modular Game Modes Engine', () => {
  it('exposes all 4 required game modes with isolated managers', () => {
    const modes = listGameModes();
    expect(modes.map((m) => m.id)).toEqual(['SOLO', 'DUO', 'SQUAD', 'CUSTOM']);
  });

  it('assigns teams properly in SOLO, DUO, SQUAD, and CUSTOM', () => {
    const users = ['u1', 'u2', 'u3', 'u4', 'u5'];

    const solo = getGameModeManager('SOLO');
    const soloTeams = solo.assignTeams(users, solo.buildSettings());
    expect([...soloTeams.values()]).toEqual([1, 2, 3, 4, 5]);

    const duo = getGameModeManager('DUO');
    const duoTeams = duo.assignTeams(users, duo.buildSettings());
    expect([...duoTeams.values()]).toEqual([1, 1, 2, 2, 3]);

    const squad = getGameModeManager('SQUAD');
    const squadTeams = squad.assignTeams(users, squad.buildSettings());
    expect([...squadTeams.values()]).toEqual([1, 1, 1, 1, 2]);

    const custom = getGameModeManager('CUSTOM');
    const customSettings = custom.buildSettings({
      maxPlayers: 10,
      teamSize: 3,
      startingHp: 150,
      friendlyFire: true,
    });
    expect(customSettings.startingHp).toBe(150);
    expect([...custom.assignTeams(users, customSettings).values()]).toEqual([
      1, 1, 1, 2, 2,
    ]);
  });

  it('prevents friendly fire in DUO/SQUAD and respects CUSTOM friendlyFire flag', () => {
    const duo = getGameModeManager('DUO');
    const duoSettings = duo.buildSettings();

    expect(
      duo.canDamageTarget(
        { userId: 'a', teamNumber: 1 },
        { userId: 'b', teamNumber: 1 },
        duoSettings
      )
    ).toBe(false);
    expect(
      duo.canDamageTarget(
        { userId: 'a', teamNumber: 1 },
        { userId: 'c', teamNumber: 2 },
        duoSettings
      )
    ).toBe(true);

    // Self-damage blocked
    expect(
      duo.canDamageTarget(
        { userId: 'a', teamNumber: 1 },
        { userId: 'a', teamNumber: 1 },
        duoSettings
      )
    ).toBe(false);

    const custom = getGameModeManager('CUSTOM');
    const ffOn = custom.buildSettings({ teamSize: 2, friendlyFire: true });
    expect(
      custom.canDamageTarget(
        { userId: 'a', teamNumber: 1 },
        { userId: 'b', teamNumber: 1 },
        ffOn
      )
    ).toBe(true);
  });

  it('evaluates SOLO and SQUAD victory conditions accurately', () => {
    const solo = getGameModeManager('SOLO');
    const soloSettings = solo.buildSettings();

    const ongoing = solo.evaluateWinner(
      [
        { userId: 'a', teamNumber: 1, isAlive: true, hp: 100, eliminations: 1, damageDealt: 100 },
        { userId: 'b', teamNumber: 2, isAlive: true, hp: 50, eliminations: 0, damageDealt: 25 },
      ],
      soloSettings,
      false
    );
    expect(ongoing.shouldEnd).toBe(false);

    const finished = solo.evaluateWinner(
      [
        { userId: 'a', teamNumber: 1, isAlive: true, hp: 80, eliminations: 1, damageDealt: 100 },
        { userId: 'b', teamNumber: 2, isAlive: false, hp: 0, eliminations: 0, damageDealt: 20 },
      ],
      soloSettings,
      false
    );
    expect(finished).toEqual({
      shouldEnd: true,
      winnerUserId: 'a',
      winnerTeam: 1,
    });

    const squad = getGameModeManager('SQUAD');
    const squadSettings = squad.buildSettings();
    const teamWin = squad.evaluateWinner(
      [
        { userId: 'a1', teamNumber: 1, isAlive: true, hp: 70, eliminations: 2, damageDealt: 200 },
        { userId: 'a2', teamNumber: 1, isAlive: true, hp: 40, eliminations: 0, damageDealt: 50 },
        { userId: 'b1', teamNumber: 2, isAlive: false, hp: 0, eliminations: 0, damageDealt: 30 },
      ],
      squadSettings,
      false
    );
    expect(teamWin.shouldEnd).toBe(true);
    expect(teamWin.winnerTeam).toBe(1);
  });
});
