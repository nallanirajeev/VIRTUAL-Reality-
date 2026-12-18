import type { CustomModeSettings, GameModeDefinition } from '@/types/game';
import { BaseGameModeManager, createBaseDefaultDefinition } from './base-mode';

export const SOLO_MODE_DEFINITION: GameModeDefinition = {
  ...createBaseDefaultDefinition(),
  id: 'SOLO',
  name: 'Solo Royale',
  tagline: 'Every player for themselves',
  description:
    'Free-for-all AR skirmish inside a stationary safe arena. Independent HP bars, zero allies, last survivor claims victory.',
  defaultMaxPlayers: 12,
  minPlayersToStart: 2,
  defaultTeamSize: 1,
  allowsFriendlyFire: false,
  accentColor: '#22d3ee',
  badgeText: '1 PLAYER / TEAM',
};

export class SoloModeManager extends BaseGameModeManager {
  readonly definition = SOLO_MODE_DEFINITION;

  override buildSettings(
    overrides?: Partial<CustomModeSettings>
  ): CustomModeSettings {
    return super.buildSettings({
      ...overrides,
      maxPlayers: this.definition.defaultMaxPlayers,
      teamSize: 1,
      friendlyFire: false,
    });
  }
}
