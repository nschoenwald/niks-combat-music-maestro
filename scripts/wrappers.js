/**
 * Nik's Combat Music Maestro: hands track changes of a running queue to the module.
 *
 * Foundry moves on inside the track's own playlist, which is wrong for a mix. `_onSoundEnd` and `_onSoundStart` are
 * internal Foundry methods (checked against 14.370). Tracks outside a queue always take Foundry's normal path.
 */

import { FADE_OPTION, MODULE_ID } from "./constants.js";
import { findQueueCombat, getTransitionFade, preloadQueueNext, requestAdvance } from "./music.js";

const PLAYLIST = "foundry.documents.Playlist.prototype";
const SOUND = "foundry.documents.PlaylistSound.prototype";

/** How long a requested fade-in stays valid while a track is still loading. */
const FADE_IN_WINDOW_MS = 30000;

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

/* The fade of the update being applied on this client, while Foundry syncs its sounds. */
let activeFade = 0;
const pendingFadeIns = new WeakMap();

/** Like Foundry's own fades, never longer than half the track. */
function clampFade(playlistSound, fade) {
  const duration = playlistSound.sound?.duration;
  return Number.isFinite(duration) ? Math.min(fade, Math.ceil(duration / 2) * 1000) : fade;
}

/**
 * Combat start and end crossfades. Foundry cuts paused sounds off without a fade, and its fade-in only knows the
 * playlist's own setting, so the fade travels as an update option and each client applies it to its own audio.
 */
function registerFadeWrappers() {
  for ( const path of [PLAYLIST, SOUND] ) {
    wrapMethod(`${path}.update`, function(wrapped, data = {}, operation = {}) {
      const fade = getTransitionFade();
      return wrapped(data, fade ? {...operation, [FADE_OPTION]: fade} : operation);
    });
    wrapMethod(`${path}._onUpdate`, function(wrapped, changed, options, userId) {
      const previous = activeFade;
      activeFade = options?.[FADE_OPTION] ?? 0;
      try {
        return wrapped(changed, options, userId);
      } finally {
        activeFade = previous;
      }
    });
  }

  wrapMethod(`${SOUND}.sync`, function(wrapped) {
    if ( !activeFade ) return wrapped();
    if ( !this.playing ) {
      if ( this.sound?.playing ) this.sound.stop({fade: clampFade(this, activeFade), volume: 0});
      return undefined;
    }
    if ( !this.sound?.playing ) pendingFadeIns.set(this, {fade: activeFade, at: Date.now()});
    return wrapped();
  });

  wrapMethod(`${SOUND}._onStart`, function(wrapped) {
    const pending = pendingFadeIns.get(this);
    pendingFadeIns.delete(this);
    const result = wrapped();
    if ( pending && this.playing && this.sound && (Date.now() - pending.at < FADE_IN_WINDOW_MS) ) {
      this.sound.fade(this.volume, {duration: clampFade(this, pending.fade), from: 0});
    }
    return result;
  });
}

export function registerQueueWrappers() {
  registerFadeWrappers();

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
