/**
 * Nik's Combat Music Maestro: entry point.
 */

import { MODULE_ID } from "./constants.js";
import { registerEncounterHooks } from "./encounter.js";
import { registerMusicHooks, setCombatMusic, setTokenConfig } from "./music.js";
import { registerPlaylistMenu } from "./playlists.js";
import { isModuleEnabled, registerSettings, setSetting, toggleEnabled } from "./settings.js";
import { registerTokenHooks } from "./token.js";
import { registerTraits } from "./traits.js";

Hooks.once("init", () => {
  registerSettings();
  registerPlaylistMenu();
  registerTraits();
  registerMusicHooks();
  registerEncounterHooks();
  registerTokenHooks();

  /**
   * Public API: `game.modules.get("niks-combat-music-maestro").api`.
   * Hooks: `niks-combat-music-maestro.priorityList` (list, combat) to add candidates,
   * `.musicChanged` (music, source, combat) and `.enabledChanged` (enabled).
   */
  game.modules.get(MODULE_ID).api = {
    isEnabled: isModuleEnabled,
    setEnabled: enabled => setSetting("enabled", !!enabled),
    toggleEnabled,
    setCombatMusic,
    setTokenConfig
  };
});
