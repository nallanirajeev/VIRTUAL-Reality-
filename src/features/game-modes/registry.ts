import type { CustomModeSettings, GameModeDefinition, GameModeId } from '@/types/game';
import type { IGameModeManager } from './base-mode';
import { CustomModeManager } from './custom-mode';
import { DuoModeManager } from './duo-mode';
import { SoloModeManager } from './solo-mode';
import { SquadModeManager } from './squad-mode';

const MODE_MANAGERS: Record<GameModeId, IGameModeManager> = {
  SOLO: new SoloModeManager(),
  DUO: new DuoModeManager(),
  SQUAD: new SquadModeManager(),
  CUSTOM: new CustomModeManager(),
};

export function getGameModeManager(mode: GameModeId): IGameModeManager {
  return MODE_MANAGERS[mode];
}

export function listGameModes(): GameModeDefinition[] {
  return [
    MODE_MANAGERS.SOLO.definition,
    MODE_MANAGERS.DUO.definition,
    MODE_MANAGERS.SQUAD.definition,
    MODE_MANAGERS.CUSTOM.definition,
  ];
}

export function resolveModeSettings(
  mode: GameModeId,
  customOverrides?: Partial<CustomModeSettings>
): CustomModeSettings {
  return MODE_MANAGERS[mode].buildSettings(customOverrides);
}
