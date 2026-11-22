/**
 * Nik's Combat Music Maestro: choosing and playing the music.
 *
 * Everything that changes documents runs on the active GM's client only, one task at a time.
 */

import {
  DEFAULT_ENCOUNTER_PRIORITY, DEFAULT_TOKEN_PRIORITY, HOOKS, MODULE_ID, debugLog, tf
} from "./constants.js";
import { getSetting, isModuleEnabled, setSetting } from "./settings.js";

/* -------------------------------------------- */
/*  Music references                            */
/* -------------------------------------------- */

/**
 * Resolve a stored reference ("playlistId" or "playlistId.trackId").
 * @param {string} [flag]
 * @returns {{data: {playlist: Playlist, track?: PlaylistSound, sound: Playlist|PlaylistSound}|null, error?: string,
 *   message?: string}}
 */
export function parseMusic(flag) {
  if ( !flag ) return {data: null};
  const match = /^([A-Za-z0-9_-]+)(?:\.([A-Za-z0-9_-]+))?$/.exec(String(flag).trim());
  if ( !match ) return {data: null, error: "INVALID", message: tf("Error.Invalid", {reference: flag})};
  const [, playlistId, trackId] = match;
  const playlist = game.playlists.get(playlistId);
  if ( !playlist ) return {data: null, error: "NOT_FOUND_PLAYLIST", message: tf("Error.NoPlaylist", {id: playlistId})};
  if ( !trackId ) return {data: {playlist, sound: playlist}};
  const track = playlist.sounds.get(trackId);
  if ( !track ) {
    return {data: null, error: "NOT_FOUND_TRACK", message: tf("Error.NoTrack", {id: trackId, playlist: playlist.name})};
  }
  return {data: {playlist, track, sound: track}};
}

export function stringifyMusic(sound) {
  return (sound?.parent ? `${sound.parent.id}.${sound.id}` : sound?.id) ?? "";
}

/** A readable "Playlist / Track" name for resolved music. */
export function musicLabel(data) {
  if ( !data ) return "";
  return data.track ? `${data.playlist.name} / ${data.track.name}` : data.playlist.name;
}

export const getCombatMusic = combat => combat?.getFlag(MODULE_ID, "currentMusic") ?? "";
export const getCombatMusicList = () => game.playlists.contents.filter(p => p.getFlag(MODULE_ID, "combat"));
export const getSelectablePlaylists = () => (
  getSetting("allowAllPlaylists") ? game.playlists.contents : getCombatMusicList()
);

export function setCombatMusic(sound, combat = game.combat, source = null) {
  return combat?.update({flags: {[MODULE_ID]: {currentMusic: stringifyMusic(sound), source}}});
}

/**
 * Store a token's music rules.
 * @param {TokenDocument} token
 * @param {string} resource                     Attribute path, e.g. "attributes.hp".
 * @param {Array<[Playlist|PlaylistSound, number]>} sounds  Music and the percentage it plays at or below.
 */
export function setTokenConfig(token, resource, sounds, priority = DEFAULT_TOKEN_PRIORITY, turnOnly = false,
  active = false) {
  const musicList = [...(sounds ?? [])].sort((a, b) => b[1] - a[1])
    .map(([sound, threshold]) => [stringifyMusic(sound), threshold]);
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

/**
 * Every piece of music competing in this combat.
 * @param {string|null} tokenId  The token whose turn it is, or null to include all turn-only music.
 * @returns {Map<{source: string, music: string}, number>}
 */
export function createPriorityList(tokenId, combat = game.combat) {
  const base = getSetting("defaultPlaylist");
  const current = getCombatMusic(combat);
  const list = new Map(getCombatMusicList().map(p => [{source: "settings", music: p.id}, Number(p.id === base)]));

  const combatMusic = combat.getFlag(MODULE_ID, "music");
  if ( combatMusic ) {
    list.set({source: "encounter", music: combatMusic},
      combat.getFlag(MODULE_ID, "priority") ?? DEFAULT_ENCOUNTER_PRIORITY);
  }

  for ( const combatant of combat.combatants ) {
    const token = combatant.token;
    if ( !token ) continue;
    const onTurn = (tokenId === null) || !token.getFlag(MODULE_ID, "turnOnly") || (token.id === tokenId);
    if ( !onTurn ) continue;
    const music = getTokenMusic(token, current);
    if ( music ) list.set({source: token.id, music}, token.getFlag(MODULE_ID, "priority") ?? DEFAULT_TOKEN_PRIORITY);
  }

  Hooks.callAll(HOOKS.priorityList, list, combat);
  return list;
}

export function getHighestPriority(list) {
  if ( !list.size ) return [];
  const max = Math.max(...list.values());
  return [...list].filter(([, priority]) => priority === max).map(([choice]) => choice);
}

export const pick = array => array[Math.floor(Math.random() * array.length)];

/** The winning candidate. Music that is already playing keeps playing when it is tied for first place. */
function chooseWinner(combat, tokenId) {
  const list = createPriorityList(tokenId, combat);
  for ( const choice of list.keys() ) {
    const parsed = parseMusic(choice.music);
    if ( parsed.data ) continue;
    list.delete(choice);
    if ( parsed.error ) console.warn(`${MODULE_ID} | ${parsed.message}`);
  }
  const best = getHighestPriority(list);
  if ( !best.length ) return null;
  const current = getCombatMusic(combat);
  const source = combat.getFlag(MODULE_ID, "source");
  return best.find(c => (c.music === current) && (c.source === source))
    ?? best.find(c => c.music === current)
    ?? pick(best);
}

/* -------------------------------------------- */
/*  Playback                                    */
/* -------------------------------------------- */

function pauseSound(sound) {
  return sound.update({playing: false, pausedTime: sound.sound?.currentTime ?? null});
}

/** Give a playlist its own mode back after it was shuffled for a fight. */
async function restorePlaylistMode(playlist) {
  const original = playlist.getFlag(MODULE_ID, "originalMode");
  if ( !Number.isInteger(original) ) return;
  const update = {flags: {[MODULE_ID]: {originalMode: null}}};

  // If someone picked another mode during the fight, that choice stays.
  if ( playlist.mode === CONST.PLAYLIST_MODES.SHUFFLE ) update.mode = original;
  await playlist.update(update);
}

/**
 * Start a whole playlist. With the shuffle setting, a sequential playlist runs in Shuffle mode until the music moves
 * on, because Foundry picks each following track from the playlist's mode.
 */
async function startPlaylist(playlist) {
  const {SEQUENTIAL, SHUFFLE} = CONST.PLAYLIST_MODES;
  if ( !getSetting("shufflePlaylists") || ![SEQUENTIAL, SHUFFLE].includes(playlist.mode) || !playlist.sounds.size ) {
    return playlist.playAll();
  }

  // Ambience that was paused for this fight continues. Anything else starts on a random track.
  const ambience = new Set(getSetting("pausedAmbienceSounds"));
  const isAmbience = sound => ambience.has(stringifyMusic(sound));
  const resumed = playlist.sounds.find(s => s.pausedTime && isAmbience(s));
  const next = resumed ?? pick(playlist.sounds.contents);
  const update = {
    playing: true,
    mode: SHUFFLE,
    sounds: playlist.sounds.map(s => ({
      _id: s.id,
      playing: s === next,
      pausedTime: isAmbience(s) ? s.pausedTime : null
    }))
  };
  if ( playlist.mode === SEQUENTIAL ) update.flags = {[MODULE_ID]: {originalMode: SEQUENTIAL}};
  return playlist.update(update);
}

async function stopPlaylist(playlist) {
  await playlist.stopAll();
  await restorePlaylistMode(playlist);
}

async function stopMusic({playlist, track}) {
  if ( track && getSetting("pauseTrack") ) return pauseSound(track);
  return track ? playlist.stopSound(track) : stopPlaylist(playlist);
}

async function startMusic({playlist, track}) {
  if ( !track ) return startPlaylist(playlist);
  if ( getSetting("pauseTrack") && Number.isFinite(track.pausedTime) ) return track.update({playing: true});
  return playlist.playSound(track);
}

async function pauseAmbience() {
  if ( !getSetting("pauseAmbience") || getSetting("pausedAmbienceSounds").length ) return;
  const playing = game.playlists.playing.flatMap(p => p.sounds.filter(s => s.playing));
  if ( !playing.length ) return;
  debugLog("Pausing ambience", playing.map(s => s.name));
  await setSetting("pausedAmbienceSounds", playing.map(stringifyMusic));
  for ( const sound of playing ) await pauseSound(sound);
}

async function applyMusic(combat, {music, source}) {
  const next = parseMusic(music).data;
  if ( !next ) return;
  const previous = getCombatMusic(combat);
  if ( previous !== music ) {
    const old = parseMusic(previous).data;
    if ( old ) await stopMusic(old);
  }
  if ( !next.sound.playing ) await startMusic(next);
  if ( (previous !== music) || (combat.getFlag(MODULE_ID, "source") !== source) ) {
    await setCombatMusic(next.sound, combat, source);
  }
  Hooks.callAll(HOOKS.musicChanged, music, source, combat);
}

async function refreshNow(combat) {
  if ( !game.user.isActiveGM || !isModuleEnabled() || !combat?.started ) return;
  const winner = chooseWinner(combat, combat.combatant?.tokenId ?? "");
  if ( !winner ) return;
  debugLog("Winner", winner);
  if ( !getCombatMusic(combat) ) await pauseAmbience();
  await applyMusic(combat, winner);
}

/** End this combat's music and bring the ambience back. */
async function finishNow(combat, {clearFlags = true} = {}) {
  if ( !game.user.isActiveGM || !getCombatMusic(combat) ) return;
  const ambience = getSetting("pausedAmbienceSounds").map(s => parseMusic(s).data?.sound).filter(Boolean);
  const current = parseMusic(getCombatMusic(combat)).data;

  if ( current && !(current.track && ambience.includes(current.track)) ) {
    if ( current.track ) await current.playlist.stopSound(current.track);
    else await stopPlaylist(current.playlist);
  }

  // Forget where this fight's paused tracks stopped, so the next fight starts them from the top.
  for ( const {music} of createPriorityList(null, combat).keys() ) {
    const track = parseMusic(music).data?.track;
    if ( track && !ambience.includes(track) && Number.isFinite(track.pausedTime) && !track.playing ) {
      await track.update({pausedTime: null});
    }
  }

  for ( const sound of ambience ) await sound.update({playing: true});
  await setSetting("pausedAmbienceSounds", []);
  if ( clearFlags ) await combat.update({flags: {[MODULE_ID]: {currentMusic: null, source: null}}});
  Hooks.callAll(HOOKS.musicChanged, "", null, combat);
}

/* -------------------------------------------- */
/*  Task queue                                  */
/* -------------------------------------------- */

let queue = Promise.resolve();

/** Run playback changes one after the other, so that overlapping updates can't interleave. */
function enqueue(task) {
  const run = queue.then(task);
  queue = run.catch(error => console.error(`${MODULE_ID} |`, error));
  return run;
}

export const refreshTurnMusic = (combat = game.combat) => enqueue(() => refreshNow(combat));
const finishCombatMusic = (combat, options) => enqueue(() => finishNow(combat, options));
const debouncedRefresh = foundry.utils.debounce(combat => refreshTurnMusic(combat), 100);

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

function onUpdateCombat(combat, changed) {
  if ( !game.user.isActiveGM ) return;
  if ( "round" in changed ) {
    if ( !combat.started ) finishCombatMusic(combat);
    else if ( !getCombatMusic(combat) ) refreshTurnMusic(combat);
  }

  // Encounter music changed, possibly by another GM.
  const flags = changed.flags?.[MODULE_ID];
  if ( combat.started && flags && (("music" in flags) || ("priority" in flags)) ) debouncedRefresh(combat);
}

function onUpdateToken(token, changed) {
  if ( !game.user.isActiveGM || !game.combat?.started || !token.combatant ) return;
  const relevant = ["delta", "actorId", "actorLink", "bar1", "bar2"].some(key => key in changed)
    || (changed.flags && (MODULE_ID in changed.flags));
  if ( relevant ) debouncedRefresh(game.combat);
}

function onUpdateActor(actor, changed) {
  if ( !game.user.isActiveGM || !game.combat?.started || !("system" in changed) ) return;
  const inCombat = game.combat.combatants.some(c => (c.actor === actor) || (actor.token?.id === c.tokenId));
  if ( inCombat ) debouncedRefresh(game.combat);
}

async function onEnabledChanged(enabled) {
  if ( !game.user.isActiveGM || !game.combat?.started ) return;
  if ( enabled ) await refreshTurnMusic(game.combat);
  else await finishCombatMusic(game.combat);
}

/** Restore playlists left shuffled when a session ended mid-fight, unless a running combat still uses them. */
async function restoreLeftoverModes() {
  if ( !game.user.isActiveGM ) return;
  const inUse = new Set(game.combats.filter(c => c.started).map(getCombatMusic));
  for ( const playlist of game.playlists ) {
    if ( !inUse.has(playlist.id) ) await restorePlaylistMode(playlist);
  }
}

export function registerMusicHooks() {
  Hooks.once("ready", () => enqueue(restoreLeftoverModes));
  Hooks.on("updateCombat", onUpdateCombat);
  Hooks.on("deleteCombat", combat => finishCombatMusic(combat, {clearFlags: false}));
  Hooks.on("combatTurnChange", combat => {
    if ( game.user.isActiveGM ) debouncedRefresh(combat);
  });
  for ( const hook of ["createCombatant", "deleteCombatant"] ) {
    Hooks.on(hook, combatant => {
      if ( game.user.isActiveGM ) debouncedRefresh(combatant.combat);
    });
  }
  Hooks.on("updateToken", onUpdateToken);
  Hooks.on("updateActor", onUpdateActor);
  Hooks.on(HOOKS.enabledChanged, onEnabledChanged);
}
