import {
  DEFAULT_MATCH_DURATION_SECONDS,
  DEFAULT_PLAY_AREA_METERS,
  DEFAULT_SHRINK_DURATION_SECONDS,
  DEFAULT_SHRINK_INTERVAL_SECONDS,
  DEFAULT_STARTING_HP,
  DEFAULT_WEAPON,
} from '@/constants/game';
import type {
  CustomModeSettings,
  GameModeDefinition,
  MatchPlayerState,
  ZoneStageConfig,
} from '@/types/game';

export interface WinnerEvaluation {
  shouldEnd: boolean;
  winnerUserId: string | null;
  winnerTeam: number | null;
}

export interface IGameModeManager {
  readonly definition: GameModeDefinition;
  buildSettings(overrides?: Partial<CustomModeSettings>): CustomModeSettings;
  assignTeams(userIds: string[], settings: CustomModeSettings): Map<string, number>;
  canDamageTarget(
    attacker: Pick<MatchPlayerState, 'userId' | 'teamNumber'>,
    target: Pick<MatchPlayerState, 'userId' | 'teamNumber'>,
    settings: CustomModeSettings
  ): boolean;
  evaluateWinner(
    players: ReadonlyArray<
      Pick<MatchPlayerState, 'userId' | 'teamNumber' | 'isAlive' | 'hp' | 'eliminations' | 'damageDealt'>
    >,
    settings: CustomModeSettings,
    matchExpired: boolean
  ): WinnerEvaluation;
}

export abstract class BaseGameModeManager implements IGameModeManager {
  abstract readonly definition: GameModeDefinition;

  buildSettings(overrides?: Partial<CustomModeSettings>): CustomModeSettings {
    const def = this.definition;
    return {
      maxPlayers: overrides?.maxPlayers ?? def.defaultMaxPlayers,
      teamSize: overrides?.teamSize ?? def.defaultTeamSize,
      startingHp: overrides?.startingHp ?? def.defaultStartingHp,
      matchDurationSeconds:
        overrides?.matchDurationSeconds ?? def.defaultMatchDurationSeconds,
      zoneStagesCount: overrides?.zoneStagesCount ?? 3,
      zoneShrinkIntervalSeconds:
        overrides?.zoneShrinkIntervalSeconds ?? def.defaultZoneShrinkIntervalSeconds,
      weaponDamage: overrides?.weaponDamage ?? def.defaultWeaponDamage,
      friendlyFire: overrides?.friendlyFire ?? def.allowsFriendlyFire,
      playAreaSizeMeters:
        overrides?.playAreaSizeMeters ?? def.defaultPlayAreaSizeMeters,
      requireCalibration: overrides?.requireCalibration ?? true,
      zoneDamagePerSecond: overrides?.zoneDamagePerSecond ?? 6,
    };
  }

  assignTeams(userIds: string[], settings: CustomModeSettings): Map<string, number> {
    const assignments = new Map<string, number>();
    const teamSize = Math.max(1, settings.teamSize);
    userIds.forEach((uid, index) => {
      assignments.set(uid, Math.floor(index / teamSize) + 1);
    });
    return assignments;
  }

  canDamageTarget(
    attacker: Pick<MatchPlayerState, 'userId' | 'teamNumber'>,
    target: Pick<MatchPlayerState, 'userId' | 'teamNumber'>,
    settings: CustomModeSettings
  ): boolean {
    if (attacker.userId === target.userId) {
      return false;
    }
    if (settings.teamSize > 1 && !settings.friendlyFire) {
      return attacker.teamNumber !== target.teamNumber;
    }
    return true;
  }

  evaluateWinner(
    players: ReadonlyArray<
      Pick<
        MatchPlayerState,
        'userId' | 'teamNumber' | 'isAlive' | 'hp' | 'eliminations' | 'damageDealt'
      >
    >,
    settings: CustomModeSettings,
    matchExpired: boolean
  ): WinnerEvaluation {
    if (players.length === 0) {
      return { shouldEnd: false, winnerUserId: null, winnerTeam: null };
    }

    const alive = players.filter((p) => p.isAlive);
    const isTeamMode = settings.teamSize > 1;

    if (!isTeamMode) {
      if (alive.length <= 1 || matchExpired) {
        const ranked = [...players].sort(
          (a, b) =>
            Number(b.isAlive) - Number(a.isAlive) ||
            b.hp - a.hp ||
            b.eliminations - a.eliminations ||
            b.damageDealt - a.damageDealt
        );
        const top = ranked[0] ?? null;
        return {
          shouldEnd: true,
          winnerUserId: top?.userId ?? null,
          winnerTeam: top?.teamNumber ?? null,
        };
      }
      return { shouldEnd: false, winnerUserId: null, winnerTeam: null };
    }

    const aliveTeams = new Set(alive.map((p) => p.teamNumber));
    if (aliveTeams.size <= 1 || matchExpired) {
      const ranked = [...players].sort(
        (a, b) =>
          Number(b.isAlive) - Number(a.isAlive) ||
          b.hp - a.hp ||
          b.eliminations - a.eliminations ||
          b.damageDealt - a.damageDealt
      );
      const top = ranked[0] ?? null;
      return {
        shouldEnd: true,
        winnerUserId: top?.userId ?? null,
        winnerTeam: top?.teamNumber ?? null,
      };
    }

    return { shouldEnd: false, winnerUserId: null, winnerTeam: null };
  }
}

export function buildZoneStagesForSettings(
  settings: CustomModeSettings
): ZoneStageConfig[] {
  const stages: ZoneStageConfig[] = [];
  const totalStages = Math.max(2, Math.min(6, settings.zoneStagesCount));
  const initialRadius = Math.max(3, settings.playAreaSizeMeters * 0.48);

  for (let i = 0; i < totalStages; i++) {
    const stageNumber = i + 1;
    // Stage 1 starts at full radius; subsequent stages shrink smoothly within play area
    const ratio = i === 0 ? 1 : Math.max(0.18, 1 - i * (0.72 / (totalStages - 1)));
    stages.push({
      stage: stageNumber,
      waitSeconds: i === 0 ? settings.zoneShrinkIntervalSeconds : settings.zoneShrinkIntervalSeconds,
      shrinkDurationSeconds: i === 0 ? 0 : DEFAULT_SHRINK_DURATION_SECONDS,
      targetRadiusMeters: Number((initialRadius * ratio).toFixed(2)),
      damagePerSecond: settings.zoneDamagePerSecond + i * 3,
    });
  }

  return stages;
}

export function createBaseDefaultDefinition(): Omit<
  GameModeDefinition,
  'id' | 'name' | 'tagline' | 'description' | 'defaultMaxPlayers' | 'minPlayersToStart' | 'defaultTeamSize' | 'allowsFriendlyFire' | 'accentColor' | 'badgeText'
> {
  return {
    defaultStartingHp: DEFAULT_STARTING_HP,
    defaultMatchDurationSeconds: DEFAULT_MATCH_DURATION_SECONDS,
    defaultZoneShrinkIntervalSeconds: DEFAULT_SHRINK_INTERVAL_SECONDS,
    defaultPlayAreaSizeMeters: DEFAULT_PLAY_AREA_METERS,
    defaultWeaponDamage: DEFAULT_WEAPON.damage,
  };
}
