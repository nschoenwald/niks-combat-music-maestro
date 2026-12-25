/**
 * Nik's Combat Music Maestro: shared constants and small helpers.
 */

export const MODULE_ID = "niks-combat-music-maestro";
export const TEMPLATE_PATH = `modules/${MODULE_ID}/templates`;

export const DEFAULT_ENCOUNTER_PRIORITY = 5;
export const DEFAULT_TOKEN_PRIORITY = 10;
export const DEFAULT_TRAIT_PRIORITY = 15;

export const HOOKS = {
  enabledChanged: `${MODULE_ID}.enabledChanged`,
  priorityList: `${MODULE_ID}.priorityList`,
  musicChanged: `${MODULE_ID}.musicChanged`,
  configChanged: `${MODULE_ID}.configChanged`,
  playbackChanged: `${MODULE_ID}.playbackChanged`
};

/** User query: a client asks the active GM's client to move the queue on, or reports a scene change. */
export const QUERY_PLAYBACK = `${MODULE_ID}.playback`;

/** Update option carrying a combat start or end crossfade (ms) to every client. */
export const FADE_OPTION = "ncmmFade";

/** Localize a key below the module's root key. */
export const t = key => game.i18n.localize(`NCMM.${key}`);

/** Localize and format a key below the module's root key. */
export const tf = (key, data) => game.i18n.format(`NCMM.${key}`, data);

/** Log to the console when the Debug Logging setting is on. */
export function debugLog(...args) {
  try {
    if ( game.settings.get(MODULE_ID, "debugLogging") ) console.log(`${MODULE_ID} |`, ...args);
  } catch {
    // The setting isn't registered yet during early startup.
  }
}
