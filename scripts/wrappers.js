/**
 * Nik's Combat Music Maestro: connects Foundry's playlists to the module's playback.
 *
 * Several of these are internal Foundry methods (checked against 14.371). Without combat music playing, they all take
 * Foundry's normal path.
 */

import { FADE_OPTION, MODULE_ID } from "./constants.js";
import { holdsAmbience, isQueueTrack, preloadQueueNext, requestAdvance, requestSceneChange } from "./playback.js";

const PLAYLIST = "foundry.documents.Playlist.prototype";
const SOUND = "foundry.documents.PlaylistSound.prototype";
const PLAYLISTS = "foundry.documents.collections.Playlists.prototype";

/** How long a requested fade-in stays valid while a track is still loading. */
const FADE_IN_WINDOW_MS = 30000;

/**
 * Wrap a method, through libWrapper if it's active.
 * @param {"WRAPPER"|"MIXED"} type  MIXED wrappers may skip Foundry's method.
 */
function wrapMethod(path, type, fn) {
  if ( game.modules.get("lib-wrapper")?.active && globalThis.libWrapper ) {
    globalThis.libWrapper.register(MODULE_ID, path, fn, type);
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

/* -------------------------------------------- */
/*  Combat fades                                */
/* -------------------------------------------- */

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
  wrapMethod(`${PLAYLIST}._onUpdate`, "WRAPPER", function(wrapped, changed, options, userId) {
    const previous = activeFade;
    activeFade = options?.[FADE_OPTION] ?? 0;
    try {
      return wrapped(changed, options, userId);
    } finally {
      activeFade = previous;
    }
  });

  wrapMethod(`${SOUND}.sync`, "MIXED", function(wrapped) {
    if ( !activeFade ) return wrapped();
    if ( !this.playing ) {
      if ( this.sound?.playing ) this.sound.stop({fade: clampFade(this, activeFade), volume: 0});
      return undefined;
    }
    if ( !this.sound?.playing ) pendingFadeIns.set(this, {fade: activeFade, at: Date.now()});
    return wrapped();
  });

  wrapMethod(`${SOUND}._onStart`, "WRAPPER", function(wrapped) {
    const pending = pendingFadeIns.get(this);
    pendingFadeIns.delete(this);
    const result = wrapped();
    if ( pending && this.playing && this.sound && (Date.now() - pending.at < FADE_IN_WINDOW_MS) ) {
      this.sound.fade(this.volume, {duration: clampFade(this, pending.fade), from: 0});
    }
    return result;
  });
}

/* -------------------------------------------- */
/*  Queue                                       */
/* -------------------------------------------- */

/** Foundry moves on inside the track's own playlist. Without an active GM, that has to do. */
function registerQueueWrappers() {
  const isOurs = sound => !!game.users.activeGM && isQueueTrack(sound);

  wrapMethod(`${PLAYLIST}._onSoundEnd`, "MIXED", function(wrapped, sound) {
    return isOurs(sound) ? requestAdvance() : wrapped(sound);
  });

  wrapMethod(`${PLAYLIST}.playNext`, "MIXED", function(wrapped, soundId, options = {}) {
    const sound = soundId ? this.sounds.get(soundId) : this.sounds.find(s => s.playing);
    return isOurs(sound) ? requestAdvance(options.direction ?? 1) : wrapped(soundId, options);
  });

  wrapMethod(`${PLAYLIST}._onSoundStart`, "MIXED", function(wrapped, sound) {
    return isQueueTrack(sound) ? preloadQueueNext(sound) : wrapped(sound);
  });
}

/* -------------------------------------------- */
/*  Scene changes                               */
/* -------------------------------------------- */

const audioOf = scene => ({playlistId: scene?.playlist?.id ?? null, soundId: scene?.playlistSound?.id ?? null});

/** The active scene's playlist and track, as Foundry last saw them. */
let sceneAudio = audioOf(null);

/**
 * Activating a scene stops the previous scene's playlist and starts the new one's. During a fight, Foundry gets a
 * stand-in whose sounds don't start, and the new playlist joins the paused ambience instead.
 */
function registerSceneWrapper() {
  Hooks.once("ready", () => {
    sceneAudio = audioOf(game.scenes.active);
  });
  Hooks.on("updateScene", (scene, changed) => {
    if ( scene.active && ["active", "playlist", "playlistSound"].some(key => key in changed) ) {
      sceneAudio = audioOf(scene);
    }
  });

  wrapMethod(`${PLAYLISTS}._onChangeScene`, "WRAPPER", async function(wrapped, scene) {
    const prior = sceneAudio;
    const next = sceneAudio = audioOf(scene);
    if ( !game.users.activeGM || !holdsAmbience() ) return wrapped(scene);
    await wrapped({
      playlist: next.playlistId ? {id: next.playlistId, playAll: async () => {}} : null,
      playlistSound: next.soundId ? {id: next.soundId, update: async () => {}} : null
    });
    return requestSceneChange(prior, next);
  });
}

export function registerWrappers() {
  registerFadeWrappers();
  registerQueueWrappers();
  registerSceneWrapper();
}
