/**
 * Nik's Combat Music Maestro: takes over what older versions stored.
 */

import { MODULE_ID } from "./constants.js";
import { findSound, parseMusic, stringifyMusic } from "./music.js";
import { getPlayback } from "./playback.js";
import { getSetting, setSetting } from "./settings.js";

/** Until 14.3 a fight's music lived in combat flags, and the paused ambience in a setting of its own. */
async function migratePlayback() {
  const paused = getSetting("pausedAmbienceSounds");
  const combats = game.combats.filter(c => c.getFlag(MODULE_ID, "currentMusic"));
  if ( !paused.length && !combats.length ) return;

  const state = getPlayback();
  if ( !state.music ) {
    state.ambience = paused.map(ref => ({ref, time: findSound(ref)?.pausedTime ?? null}));
    const combat = combats.find(c => c.started);
    if ( combat ) {
      const music = combat.getFlag(MODULE_ID, "currentMusic");
      const {data} = parseMusic(music);
      const playing = data?.track ?? data?.playlists.flatMap(p => p.sounds.contents).find(s => s.playing);
      Object.assign(state, {
        combatId: combat.id,
        music,
        source: combat.getFlag(MODULE_ID, "source") ?? null,
        track: combat.getFlag(MODULE_ID, "queueTrack") || stringifyMusic(playing),
        serial: state.serial + 1
      });
      if ( data?.playlist?.mode === CONST.PLAYLIST_MODES.SIMULTANEOUS && !data.track ) state.track = "";
    }
    await setSetting("playback", state);
  }
  await setSetting("pausedAmbienceSounds", []);
  for ( const combat of combats ) {
    await combat.update({flags: {[MODULE_ID]: {currentMusic: null, source: null, queueTrack: null}}});
  }
}

/** 14.1.0 switched playlists to Shuffle during a fight, so one can still be in that state. */
async function restorePlaylistModes() {
  for ( const playlist of game.playlists ) {
    const original = playlist.getFlag(MODULE_ID, "originalMode");
    if ( !Number.isInteger(original) ) continue;
    const update = {flags: {[MODULE_ID]: {originalMode: null}}};

    // If someone picked another mode in the meantime, that choice stays.
    if ( playlist.mode === CONST.PLAYLIST_MODES.SHUFFLE ) update.mode = original;
    await playlist.update(update);
  }
}

export async function migrateWorld() {
  if ( !game.user.isActiveGM ) return;
  await migratePlayback();
  await restorePlaylistModes();
}
