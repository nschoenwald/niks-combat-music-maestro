/**
 * Nik's Combat Music Maestro: which music plays. References, token rules and priorities.
 *
 * Nothing here changes documents or plays anything, that's `playback.js`.
 *
 * A music reference is "playlistId", "playlistId.trackId", or a mix "idA+idB+idC".
 */

import { DEFAULT_ENCOUNTER_PRIORITY, DEFAULT_TOKEN_PRIORITY, HOOKS, MODULE_ID, debugLog, tf } from "./constants.js";
import { pick, shuffledPass } from "./queue.js";
import { getSetting } from "./settings.js";

/* -------------------------------------------- */
/*  Music references                            */
/* -------------------------------------------- */

function parseMix(reference) {
  if ( !/^[A-Za-z0-9_-]+(?:\+[A-Za-z0-9_-]+)+$/.test(reference) ) {
    return {data: null, error: "INVALID", message: tf("Error.Invalid", {reference})};
  }
  const ids = reference.split("+");
  const playlists = ids.map(id => game.playlists.get(id)).filter(Boolean);
  if ( !playlists.length ) {
    return {data: null, error: "NOT_FOUND_PLAYLIST", message: tf("Error.NoPlaylist", {id: ids.join(", ")})};
  }
  if ( !playlists.some(p => p.sounds.size) ) {
    return {data: null, error: "EMPTY_MIX", message: tf("Error.EmptyMix", {
      playlists: playlists.map(p => p.name).join(", ")
    })};
  }
  return {data: {mix: true, playlists}};
}

/**
 * Resolve a stored reference. Playlists missing from a mix are skipped.
 * @param {string} [flag]
 * @returns {{data: {playlists: Playlist[], mix?: boolean, playlist?: Playlist, track?: PlaylistSound,
 *   sound?: Playlist|PlaylistSound}|null, error?: string, message?: string}}
 */
export function parseMusic(flag) {
  if ( !flag ) return {data: null};
  const reference = String(flag).trim();
  if ( reference.includes("+") ) return parseMix(reference);
  const match = /^([A-Za-z0-9_-]+)(?:\.([A-Za-z0-9_-]+))?$/.exec(reference);
  if ( !match ) return {data: null, error: "INVALID", message: tf("Error.Invalid", {reference: flag})};
  const [, playlistId, trackId] = match;
  const playlist = game.playlists.get(playlistId);
  if ( !playlist ) return {data: null, error: "NOT_FOUND_PLAYLIST", message: tf("Error.NoPlaylist", {id: playlistId})};
  if ( !trackId ) return {data: {playlist, playlists: [playlist], sound: playlist}};
  const track = playlist.sounds.get(trackId);
  if ( !track ) {
    return {data: null, error: "NOT_FOUND_TRACK", message: tf("Error.NoTrack", {id: trackId, playlist: playlist.name})};
  }
  return {data: {playlist, playlists: [playlist], track, sound: track}};
}

export function stringifyMusic(sound) {
  return (sound?.parent ? `${sound.parent.id}.${sound.id}` : sound?.id) ?? "";
}

/** The reference for several playlists. The order is fixed, so the same selection is always the same music. */
export function combineMusic(playlists) {
  const ids = [...new Set(playlists.map(p => p?.id ?? p).filter(Boolean))].sort();
  return ids.join("+");
}

/** A readable name for resolved music. */
export function musicLabel(data) {
  if ( !data ) return "";
  if ( data.mix ) return data.playlists.map(p => p.name).join(" + ");
  return data.track ? `${data.playlist.name} / ${data.track.name}` : data.playlist.name;
}

/** Resolve a track reference to its sound. */
export const findSound = reference => parseMusic(reference).data?.track ?? null;

export const isSequential = playlist => [CONST.PLAYLIST_MODES.SEQUENTIAL, CONST.PLAYLIST_MODES.SHUFFLE]
  .includes(playlist.mode);

/** A whole simultaneous playlist plays all its tracks at once. Everything else plays one track after another. */
export const isSimultaneous = data => !data.mix && !data.track
  && (data.playlist.mode === CONST.PLAYLIST_MODES.SIMULTANEOUS);

/** Like `parseMusic`, but whole playlists that can't play anything are an error too. */
export function parsePlayable(reference) {
  const parsed = parseMusic(reference);
  const {data} = parsed;
  if ( !data || data.mix || data.track ) return parsed;
  const {playlist} = data;
  if ( !playlist.sounds.size ) {
    return {data: null, error: "EMPTY", message: tf("Error.Empty", {playlist: playlist.name})};
  }
  if ( playlist.mode === CONST.PLAYLIST_MODES.DISABLED ) {
    return {data: null, error: "SOUNDBOARD", message: tf("Error.Soundboard", {playlist: playlist.name})};
  }
  return parsed;
}

/** One full pass over the music's tracks. `avoid` won't come first when shuffling. */
export function buildPass(data, avoid) {
  if ( data.track ) return [stringifyMusic(data.track)];
  if ( getSetting("shufflePlaylists") ) {
    return shuffledPass(data.playlists.flatMap(p => p.sounds.contents.map(stringifyMusic)), avoid);
  }
  const playlists = [...data.playlists].sort((a, b) => a.name.localeCompare(b.name));
  return playlists.flatMap(p => p.playbackOrder.map(id => `${p.id}.${id}`));
}

export const getCombatMusicList = () => game.playlists.contents.filter(p => p.getFlag(MODULE_ID, "combat"));
export const getSelectablePlaylists = () => (
  getSetting("allowAllPlaylists") ? game.playlists.contents : getCombatMusicList()
);
const isCombining = () => getSetting("combatPlaylistMode") === "combine";

/**
 * Store a token's music rules.
 * @param {TokenDocument} token
 * @param {string} resource                     Attribute path, e.g. "attributes.hp".
 * @param {Array<[Playlist|PlaylistSound|string, number]>} sounds  Music (a document or a reference, see
 *                                              `combineMusic`) and the percentage it plays at or below.
 */
export function setTokenConfig(token, resource, sounds, priority = DEFAULT_TOKEN_PRIORITY, turnOnly = false,
  active = false) {
  const musicList = [...(sounds ?? [])].sort((a, b) => b[1] - a[1])
    .map(([sound, threshold]) => [typeof sound === "string" ? sound : stringifyMusic(sound), threshold]);
  return token.update({flags: {[MODULE_ID]: {active, resource, priority, musicList, turnOnly}}});
}

/* -------------------------------------------- */
/*  Token rules                                 */
/* -------------------------------------------- */

/**
 * Read the attribute a token's music follows. Works for placed tokens and prototype tokens.
 * @returns {object|null}
 */
export function getTrackedAttribute(token, resource) {
  // PrototypeToken has no getBarAttribute of its own, but provides everything the document's method reads.
  const getBar = foundry.utils.getDocumentClass("Token").prototype.getBarAttribute;
  const read = (bar, alternative) => getBar.call(token, bar, {alternative});
  if ( resource ) return read("", resource);
  return read("", "attributes.hp") ?? read("bar1");
}

/** The music a set of token rules selects right now. */
export function resolveTokenMusic(token, {active, resource, musicList}, preferred) {
  if ( !active || !musicList?.some(row => row[0]) ) return undefined;
  const attribute = getTrackedAttribute(token, resource);
  const percent = attribute?.max ? (100 * Math.min(attribute.value, attribute.max)) / attribute.max : 100;

  // Lowest threshold at or above the current value. Of equal thresholds, the row further down the list wins.
  const row = [...musicList].reverse().sort((a, b) => a[1] - b[1]).find(([, threshold]) => percent <= threshold);
  if ( !row ) return undefined;
  debugLog("Token music matched", {token: token.name, percent, row});
  if ( row[0] ) return row[0];

  // An empty row stands for "any combat playlist".
  const pool = getCombatMusicList();
  if ( !pool.length ) return undefined;
  if ( isCombining() && (pool.length > 1) ) return combineMusic(pool);
  const base = getSetting("defaultPlaylist");
  const chosen = pool.find(p => p.id === base) ?? pool.find(p => p.id === preferred) ?? pick(pool);
  return chosen.id;
}

export function getTokenMusic(token, preferred) {
  const get = key => token.getFlag(MODULE_ID, key);
  return resolveTokenMusic(token, {active: get("active"), resource: get("resource"), musicList: get("musicList")},
    preferred);
}

/* -------------------------------------------- */
/*  Priorities                                  */
/* -------------------------------------------- */

/** Do this combatant's token and trait rules compete? */
export function isCompeting(combatant) {
  if ( !combatant.token ) return false;
  if ( getSetting("ignoreDefeated") && combatant.isDefeated ) return false;
  return !(getSetting("ignoreHidden") && (combatant.hidden || combatant.token.hidden));
}

/**
 * Every piece of music competing in this combat.
 * @param {Combat} combat
 * @param {string} [current]  The music that's playing. An empty token row prefers it.
 * @returns {Map<{source: string, music: string}, number>}
 */
export function createPriorityList(combat, current = "") {
  const base = getSetting("defaultPlaylist");
  const pool = getCombatMusicList();
  const list = new Map();
  if ( isCombining() && (pool.length > 1) ) list.set({source: "settings", music: combineMusic(pool)}, 0);
  else for ( const p of pool ) list.set({source: "settings", music: p.id}, Number(p.id === base));

  const combatMusic = combat.getFlag(MODULE_ID, "music");
  if ( combatMusic ) {
    list.set({source: "encounter", music: combatMusic},
      combat.getFlag(MODULE_ID, "priority") ?? DEFAULT_ENCOUNTER_PRIORITY);
  }

  const turnToken = combat.combatant?.tokenId;
  for ( const combatant of combat.combatants ) {
    if ( !isCompeting(combatant) ) continue;
    const token = combatant.token;
    if ( token.getFlag(MODULE_ID, "turnOnly") && (token.id !== turnToken) ) continue;
    const music = getTokenMusic(token, current);
    if ( music ) list.set({source: token.id, music}, token.getFlag(MODULE_ID, "priority") ?? DEFAULT_TOKEN_PRIORITY);
  }

  Hooks.callAll(HOOKS.priorityList, list, combat);
  return list;
}

const warned = new Set();

/** Report unusable music once, not on every turn. */
function warnOnce(message) {
  if ( !message || warned.has(message) ) return;
  warned.add(message);
  console.warn(`${MODULE_ID} | ${message}`);
}

/**
 * The winning candidate. Music that is already playing keeps playing when it is tied for first place.
 * @param {Combat} combat
 * @param {{music: string, source: string|null}} current
 * @returns {{music: string, source: string|null}|null}
 */
export function chooseWinner(combat, current) {
  const override = combat.getFlag(MODULE_ID, "override");
  if ( override?.music ) {
    const {data, message} = parsePlayable(override.music);
    if ( data ) return {music: override.music, source: override.source ?? "api"};
    warnOnce(message);
  }

  let best = [];
  let highest = -Infinity;
  for ( const [choice, priority] of createPriorityList(combat, current.music) ) {
    const {data, message} = parsePlayable(choice.music);
    if ( !data ) {
      warnOnce(message);
      continue;
    }
    if ( priority > highest ) {
      highest = priority;
      best = [];
    }
    if ( priority === highest ) best.push(choice);
  }
  return best.find(c => (c.music === current.music) && (c.source === current.source))
    ?? best.find(c => c.music === current.music)
    ?? pick(best)
    ?? null;
}
