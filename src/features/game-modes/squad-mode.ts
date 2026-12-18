import type { CustomModeSettings, GameModeDefinition } from '@/types/game';
import { BaseGameModeManager, createBaseDefaultDefinition } from './base-mode';

export const SQUAD_MODE_DEFINITION: GameModeDefinition = {
  ...createBaseDefaultDefinition(),
  id: 'SQUAD',
  name: 'Squad Tactical',
  tagline: 'Four-player coordinated units',
  description:
    'Four players per team with color-coded AR squad beacons, live teammate HP telemetry, friendly-fire safety, and squad survival victory.',
  defaultMaxPlayers: 16,
  minPlayersToStart: 2,
  defaultTeamSize: 4,
  allowsFriendlyFire: false,
  accentColor: '#10b981',
  badgeText: '4 PLAYERS / TEAM',
};

export class SquadModeManager extends BaseGameModeManager {
  readonly definition = SQUAD_MODE_DEFINITION;

  override buildSettings(
    overrides?: Partial<CustomModeSettings>
  ): CustomModeSettings {
    return super.buildSettings({
      ...overrides,
      maxPlayers: this.definition.defaultMaxPlayers,
      teamSize: 4,
      friendlyFire: false,
    });
  }
}
