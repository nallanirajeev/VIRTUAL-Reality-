import { CustomSettingsSchema } from '@/lib/validation/schemas';
import type { CustomModeSettings, GameModeDefinition } from '@/types/game';
import { BaseGameModeManager, createBaseDefaultDefinition } from './base-mode';

export const CUSTOM_MODE_DEFINITION: GameModeDefinition = {
  ...createBaseDefaultDefinition(),
  id: 'CUSTOM',
  name: 'Custom Arena',
  tagline: 'Full host rulebook control',
  description:
    'Configure lobby capacity, team size, starting HP, match length, zone stage count, shrink intervals, and virtual weapon damage.',
  defaultMaxPlayers: 16,
  minPlayersToStart: 2,
  defaultTeamSize: 2,
  allowsFriendlyFire: false,
  accentColor: '#f59e0b',
  badgeText: 'CUSTOM RULESET',
};

export class CustomModeManager extends BaseGameModeManager {
  readonly definition = CUSTOM_MODE_DEFINITION;

  override buildSettings(overrides?: Partial<CustomModeSettings>): CustomModeSettings {
    const parsed = CustomSettingsSchema.parse(overrides ?? {});
    const teamSize = Math.min(parsed.teamSize, parsed.maxPlayers);
    return {
      ...parsed,
      teamSize,
    };
  }
}
