import type { CustomModeSettings, GameModeDefinition } from '@/types/game';
import { BaseGameModeManager, createBaseDefaultDefinition } from './base-mode';

export const DUO_MODE_DEFINITION: GameModeDefinition = {
  ...createBaseDefaultDefinition(),
  id: 'DUO',
  name: 'Duo Strike',
  tagline: 'Two-player tactical pairs',
  description:
    'Partner up in two-player squads with shared team health indicators, friendly-fire protection, and shared victory conditions.',
  defaultMaxPlayers: 12,
  minPlayersToStart: 2,
  defaultTeamSize: 2,
  allowsFriendlyFire: false,
  accentColor: '#a855f7',
  badgeText: '2 PLAYERS / TEAM',
};

export class DuoModeManager extends BaseGameModeManager {
  readonly definition = DUO_MODE_DEFINITION;

  override buildSettings(
    overrides?: Partial<CustomModeSettings>
  ): CustomModeSettings {
    return super.buildSettings({
      ...overrides,
      maxPlayers: this.definition.defaultMaxPlayers,
      teamSize: 2,
      friendlyFire: false,
    });
  }
}
