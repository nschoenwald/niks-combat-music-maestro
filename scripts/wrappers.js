/**
 * Nik's Combat Music Maestro: hands track changes of a running queue to the module.
 *
 * Foundry moves on inside the track's own playlist, which is wrong for a mix. `_onSoundEnd` and `_onSoundStart` are
 * internal Foundry methods (checked against 14.370). Tracks outside a queue always take Foundry's normal path.
 */

import { MODULE_ID } from "./constants.js";
import { findQueueCombat, preloadQueueNext, requestAdvance } from "./music.js";

const PLAYLIST = "foundry.documents.Playlist.prototype";

/** Wrap a method. These wrappers may skip Foundry's method, so libWrapper registers them as MIXED. */
function wrapMethod(path, fn) {
  if ( game.modules.get("lib-wrapper")?.active && globalThis.libWrapper ) {
    globalThis.libWrapper.register(MODULE_ID, path, fn, "MIXED");
    return;
  }
  const index = path.lastIndexOf(".");
  const owner = foundry.utils.getProperty(globalThis, path.slice(0, index));
  const method = path.slice(index + 1);
  const original = owner[method];
  owner[method] = function(...args) {
    return fn.call(this, original.bind(this), ...args);
  };
}

/** The combat whose queue owns this track. Without an active GM, Foundry's normal playback takes over. */
const queueCombat = sound => (sound && game.users.activeGM ? findQueueCombat(sound) : null);

export function registerQueueWrappers() {
  wrapMethod(`${PLAYLIST}._onSoundEnd`, function(wrapped, sound) {
    const combat = queueCombat(sound);
    return combat ? requestAdvance(combat, sound) : wrapped(sound);
  });

  wrapMethod(`${PLAYLIST}.playNext`, function(wrapped, soundId, options = {}) {
    const sound = soundId ? this.sounds.get(soundId) : this.sounds.find(s => s.playing);
    const combat = queueCombat(sound);
    return combat ? requestAdvance(combat, sound, options.direction ?? 1) : wrapped(soundId, options);
  });

  wrapMethod(`${PLAYLIST}._onSoundStart`, function(wrapped, sound) {
    const combat = findQueueCombat(sound);
    if ( !combat ) return wrapped(sound);
    return preloadQueueNext(combat, sound);
  });
}
