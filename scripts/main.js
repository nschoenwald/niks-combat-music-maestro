/**
 * Nik's Combat Music Maestro: entry point.
 */

import { HOOKS, MODULE_ID, QUERY_PLAYBACK } from "./constants.js";
import { registerEncounterHooks, setCombatMusic } from "./encounter.js";
import { migrateWorld } from "./migration.js";
import { combineMusic, setTokenConfig } from "./music.js";
import { enqueue, onPlaybackChange, onPlaybackQuery, registerPlaybackHooks, syncMusic } from "./playback.js";
import { registerPlaylistMenu } from "./playlists.js";
import { isModuleEnabled, registerSettings, setSetting, toggleEnabled } from "./settings.js";
import { registerTokenHooks } from "./token.js";
import { registerTraits } from "./traits.js";
import { registerWrappers } from "./wrappers.js";

Hooks.once("setup", registerWrappers);

Hooks.once("init", () => {
  CONFIG.queries[QUERY_PLAYBACK] = onPlaybackQuery;
  registerSettings();
  registerPlaylistMenu();
  registerTraits();
  Hooks.on(HOOKS.playbackChanged, onPlaybackChange);
  registerPlaybackHooks();
  registerEncounterHooks();
  registerTokenHooks();

  /**
   * Public API: `game.modules.get("niks-combat-music-maestro").api`.
   * Hooks: `niks-combat-music-maestro.priorityList` (list, combat) to add candidates,
   * `.musicChanged` (music, source, combat) and `.enabledChanged` (enabled). The last two run on every client.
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

// Also picks up a fight that started or ended while no GM was connected.
Hooks.once("ready", () => {
  enqueue(migrateWorld);
  syncMusic();
});
