/**
 * Nik's Combat Music Maestro: entry point.
 */

import { MODULE_ID, QUERY_ADVANCE } from "./constants.js";
import { registerEncounterHooks } from "./encounter.js";
import { combineMusic, onAdvanceQuery, registerMusicHooks, setCombatMusic, setTokenConfig } from "./music.js";
import { registerPlaylistMenu } from "./playlists.js";
import { isModuleEnabled, registerSettings, setSetting, toggleEnabled } from "./settings.js";
import { registerTokenHooks } from "./token.js";
import { registerTraits } from "./traits.js";
import { registerQueueWrappers } from "./wrappers.js";

Hooks.once("setup", registerQueueWrappers);

Hooks.once("init", () => {
  CONFIG.queries[QUERY_ADVANCE] = onAdvanceQuery;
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
    combineMusic,
    setCombatMusic,
    setTokenConfig
  };
});
