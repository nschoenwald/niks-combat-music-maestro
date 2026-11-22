/**
 * Nik's Combat Music Maestro: choosing and playing the music.
 *
 * Everything that changes documents runs on the active GM's client only, one task at a time.
 *
 * A music reference is "playlistId", "playlistId.trackId", or a mix "idA+idB+idC". Mixes and shuffled playlists are
 * played from a queue stored on the combat (flags `queues` and `queueTrack`). The tracks stay in their own playlists.
 */

import {
  DEFAULT_ENCOUNTER_PRIORITY, DEFAULT_TOKEN_PRIORITY, HOOKS, MODULE_ID, QUERY_ADVANCE, debugLog, tf
} from "./constants.js";
import { getSetting, isModuleEnabled, setSetting } from "./settings.js";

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

export const getCombatMusic = combat => combat?.getFlag(MODULE_ID, "currentMusic") ?? "";
export const getCombatMusicList = () => game.playlists.contents.filter(p => p.getFlag(MODULE_ID, "combat"));
export const getSelectablePlaylists = () => (
  getSetting("allowAllPlaylists") ? game.playlists.contents : getCombatMusicList()
);
const isCombining = () => getSetting("combatPlaylistMode") === "combine";

export function setCombatMusic(sound, combat = game.combat, source = null) {
  return combat?.update({flags: {[MODULE_ID]: {currentMusic: stringifyMusic(sound), source}}});
}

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

/**
 * Every piece of music competing in this combat.
 * @param {string|null} tokenId  The token whose turn it is, or null to include all turn-only music.
 * @returns {Map<{source: string, music: string}, number>}
 */
export function createPriorityList(tokenId, combat = game.combat) {
  const base = getSetting("defaultPlaylist");
  const current = getCombatMusic(combat);
  const pool = getCombatMusicList();
  const list = new Map();
  if ( isCombining() && (pool.length > 1) ) list.set({source: "settings", music: combineMusic(pool)}, 0);
  else for ( const p of pool ) list.set({source: "settings", music: p.id}, Number(p.id === base));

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
/*  Queue                                       */
/* -------------------------------------------- */

const isSequentialMode = playlist => [CONST.PLAYLIST_MODES.SEQUENTIAL, CONST.PLAYLIST_MODES.SHUFFLE]
  .includes(playlist.mode);

/** Mixes always play from a queue. A single playlist does when shuffling, unless it's soundboard or simultaneous. */
function usesQueue(data) {
  if ( data.mix ) return true;
  return !data.track && getSetting("shufflePlaylists") && isSequentialMode(data.playlist)
    && (data.playlist.sounds.size > 0);
}

function shuffled(array) {
  const result = [...array];
  for ( let i = result.length - 1; i > 0; i-- ) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** One full pass over the music's tracks. `avoid` won't come first, so no track plays twice in a row. */
function buildOrder(data, avoid) {
  if ( !getSetting("shufflePlaylists") ) {
    const playlists = [...data.playlists].sort((a, b) => a.name.localeCompare(b.name));
    return playlists.flatMap(p => p.playbackOrder.map(id => `${p.id}.${id}`));
  }
  const order = shuffled(data.playlists.flatMap(p => p.sounds.contents.map(stringifyMusic)));
  if ( (order.length > 1) && (order[0] === avoid) ) [order[0], order[1]] = [order[1], order[0]];
  return order;
}

/** Keep a following track in the queue, so every client can preload it. New tracks join here. */
function extendQueue(data, state) {
  if ( state.index < state.order.length - 1 ) return state;
  const last = state.order[state.index];
  return {order: [last, ...buildOrder(data, last)], index: 0};
}

/** The next playable track. Deleted tracks are skipped. */
function nextInQueue(data, state, direction = 1) {
  const extended = extendQueue(data, state);
  const {order} = extended;
  let {index} = extended;
  for ( let n = 0; n < order.length; n++ ) {
    index = (index + direction + order.length) % order.length;
    const track = parseMusic(order[index]).data?.track;
    if ( track ) return {track, state: extendQueue(data, {order, index})};
  }
  return null;
}

/** Find the combat whose queue is playing this track. */
export function findQueueCombat(sound) {
  const reference = stringifyMusic(sound);
  return game.combats.find(c => c.started && (c.getFlag(MODULE_ID, "queueTrack") === reference)) ?? null;
}

/** Start a queue track without disturbing paused positions of other tracks in its playlist. */
async function playTrack(track) {
  const playlist = track.parent;
  const sounds = [{_id: track.id, playing: true}];
  if ( isSequentialMode(playlist) ) {
    for ( const other of playlist.sounds ) {
      if ( (other !== track) && other.playing ) sounds.push({_id: other.id, playing: false});
    }
  }
  return playlist.update({playing: true, sounds});
}

async function playQueueTrack(combat, key, state, track, {resume = false} = {}) {
  await combat.update({flags: {[MODULE_ID]: {
    queueTrack: stringifyMusic(track),
    queues: {[key]: state}
  }}});
  const keepPosition = resume && getSetting("pauseTrack");
  const isAmbience = getSetting("pausedAmbienceSounds").includes(stringifyMusic(track));
  if ( !keepPosition && !isAmbience && Number.isFinite(track.pausedTime) ) await track.update({pausedTime: null});
  return playTrack(track);
}

async function startQueue(combat, key, data) {
  const ambience = new Set(getSetting("pausedAmbienceSounds"));
  const tracks = data.playlists.flatMap(p => p.sounds.contents);
  const resumed = tracks.find(s => s.pausedTime && ambience.has(stringifyMusic(s)));
  const saved = combat.getFlag(MODULE_ID, "queues")?.[key];
  const savedTrack = saved ? parseMusic(saved.order[saved.index]).data?.track : null;

  let state;
  let track;
  if ( resumed ) {
    const reference = stringifyMusic(resumed);
    state = {order: [reference, ...buildOrder(data, reference).filter(r => r !== reference)], index: 0};
    track = resumed;
  } else if ( savedTrack ) {
    state = saved;
    track = savedTrack;
  } else {
    const order = buildOrder(data);
    if ( !order.length ) return;
    state = {order, index: 0};
    track = parseMusic(order[0]).data?.track;
  }
  if ( track ) await playQueueTrack(combat, key, extendQueue(data, state), track, {resume: true});
}

async function stopQueueTrack(combat) {
  const track = parseMusic(combat.getFlag(MODULE_ID, "queueTrack")).data?.track;

  // Clear the flag first, so that the stopping track no longer counts as the queue's current one.
  await combat.update({flags: {[MODULE_ID]: {queueTrack: null}}});
  if ( !track?.playing ) return;
  if ( getSetting("pauseTrack") ) await pauseSound(track);
  else await track.parent.stopSound(track);
}

/** Move a queue on. Reports can arrive from several clients, so only the track that's still current counts. */
async function advanceNow(combatId, reference, direction) {
  const combat = game.combats.get(combatId);
  if ( !game.user.isActiveGM || !combat?.started ) return;
  if ( combat.getFlag(MODULE_ID, "queueTrack") !== reference ) return;
  const music = getCombatMusic(combat);
  const data = parseMusic(music).data;
  const state = combat.getFlag(MODULE_ID, "queues")?.[music];
  if ( !data || !state ) return;
  const next = nextInQueue(data, state, direction);
  if ( !next ) return;
  const previous = parseMusic(reference).data?.track;
  if ( previous ) await previous.parent.stopSound(previous);
  await playQueueTrack(combat, music, next.state, next.track);
}

/** A track of a queue ended, or someone pressed skip. */
export function requestAdvance(combat, sound, direction = 1) {
  const track = stringifyMusic(sound);
  if ( game.user.isActiveGM ) return enqueue(() => advanceNow(combat.id, track, direction));
  return game.users.activeGM?.query(QUERY_ADVANCE, {combatId: combat.id, track, direction});
}

/** Handle another client's report. Only users who own the playlist can move its queue. */
export async function onAdvanceQuery({combatId, track, direction}, {user}) {
  if ( !game.user.isActiveGM ) return false;
  const sound = parseMusic(track).data?.track;
  if ( !sound?.parent.testUserPermission(user, "OWNER") ) return false;
  await enqueue(() => advanceNow(combatId, track, direction === -1 ? -1 : 1));
  return true;
}

/** Schedule loading the queue's next track, in place of Foundry's next track of the same playlist. */
export function preloadQueueNext(combat, sound) {
  const seconds = CONFIG.Playlist.autoPreloadSeconds;
  const duration = sound.sound?.duration;
  if ( !Number.isNumeric(seconds) || !Number.isFinite(duration) ) return;
  const state = combat.getFlag(MODULE_ID, "queues")?.[getCombatMusic(combat)];
  const next = state ? parseMusic(state.order[state.index + 1]).data?.track : null;
  if ( !next || (next === sound) ) return;
  clearTimeout(sound._preloadTimer);
  sound._preloadTimer = setTimeout(() => {
    if ( sound.playing ) next.load();
  }, Math.max(0, (duration - seconds) * 1000));
}

/* -------------------------------------------- */
/*  Playback                                    */
/* -------------------------------------------- */

function pauseSound(sound) {
  return sound.update({playing: false, pausedTime: sound.sound?.currentTime ?? null});
}

/**
 * Give a playlist its own mode back. 14.1.0 switched playlists to Shuffle during a fight, so one can still be in that
 * state after updating.
 */
async function restorePlaylistMode(playlist) {
  const original = playlist.getFlag(MODULE_ID, "originalMode");
  if ( !Number.isInteger(original) ) return;
  const update = {flags: {[MODULE_ID]: {originalMode: null}}};

  // If someone picked another mode during the fight, that choice stays.
  if ( playlist.mode === CONST.PLAYLIST_MODES.SHUFFLE ) update.mode = original;
  await playlist.update(update);
}

async function stopMusic(combat, data) {
  if ( combat.getFlag(MODULE_ID, "queueTrack") ) await stopQueueTrack(combat);
  else if ( data?.track && getSetting("pauseTrack") ) await pauseSound(data.track);
  else if ( data?.track ) await data.playlist.stopSound(data.track);
  else if ( data && !data.mix ) await data.playlist.stopAll();
  for ( const playlist of data?.playlists ?? [] ) await restorePlaylistMode(playlist);
}

async function startMusic(combat, music, data) {
  if ( usesQueue(data) ) return startQueue(combat, music, data);
  const {playlist, track} = data;
  if ( !track ) return playlist.playAll();
  if ( getSetting("pauseTrack") && Number.isFinite(track.pausedTime) ) return track.update({playing: true});
  return playlist.playSound(track);
}

function isMusicPlaying(combat, data) {
  const queued = parseMusic(combat.getFlag(MODULE_ID, "queueTrack")).data?.track;
  if ( queued ) return queued.playing && data.playlists.includes(queued.parent);
  return data.mix ? false : data.sound.playing;
}

/**
 * Pause what's playing. Sounds in the winning playlists can continue as combat music right away, so they don't fade.
 * @param {Playlist[]} winnerPlaylists
 */
async function pauseAmbience(winnerPlaylists = []) {
  if ( !getSetting("pauseAmbience") || getSetting("pausedAmbienceSounds").length ) return;
  const playing = game.playlists.playing.flatMap(p => p.sounds.filter(s => s.playing));
  if ( !playing.length ) return;
  debugLog("Pausing ambience", playing.map(s => s.name));
  await setSetting("pausedAmbienceSounds", playing.map(stringifyMusic));
  const fade = transitionFade;
  for ( const sound of playing ) {
    transitionFade = winnerPlaylists.includes(sound.parent) ? 0 : fade;
    await pauseSound(sound);
  }
  transitionFade = fade;
}

/* The crossfade (ms) of the combat start or end in progress on this client. 0 outside of one. */
let transitionFade = 0;
export const getTransitionFade = () => transitionFade;

/** Run a combat start or end. Playlist updates made meanwhile carry the fade to every client. */
async function withFade(task) {
  transitionFade = Math.round((getSetting("combatFade") ?? 0) * 1000);
  try {
    return await task();
  } finally {
    transitionFade = 0;
  }
}

async function startCombatMusic(combat, winner) {
  const playlists = parseMusic(winner.music).data?.playlists ?? [];

  // Ambience from the winning playlist continues as the combat music, so a fade-in would make it dip.
  const continues = getSetting("pauseAmbience") && !getSetting("pausedAmbienceSounds").length
    && playlists.some(p => p.playing);
  await pauseAmbience(playlists);
  if ( continues ) transitionFade = 0;
  await applyMusic(combat, winner);
}

async function applyMusic(combat, {music, source}) {
  const next = parseMusic(music).data;
  if ( !next ) return;
  const previous = getCombatMusic(combat);
  if ( previous !== music ) await stopMusic(combat, parseMusic(previous).data);
  if ( !isMusicPlaying(combat, next) ) await startMusic(combat, music, next);
  if ( (previous !== music) || (combat.getFlag(MODULE_ID, "source") !== source) ) {
    await combat.update({flags: {[MODULE_ID]: {currentMusic: music, source}}});
  }
  Hooks.callAll(HOOKS.musicChanged, music, source, combat);
}

async function refreshNow(combat) {
  if ( !game.user.isActiveGM || !isModuleEnabled() || !combat?.started ) return;
  const winner = chooseWinner(combat, combat.combatant?.tokenId ?? "");
  if ( !winner ) return;
  debugLog("Winner", winner);
  if ( !getCombatMusic(combat) ) await withFade(() => startCombatMusic(combat, winner));
  else await applyMusic(combat, winner);
}

/** End this combat's music and bring the ambience back. */
async function finishNow(combat, {clearFlags = true} = {}) {
  if ( !game.user.isActiveGM || !getCombatMusic(combat) ) return;
  const ambience = getSetting("pausedAmbienceSounds").map(s => parseMusic(s).data?.sound).filter(Boolean);
  const current = parseMusic(getCombatMusic(combat)).data;
  const queued = parseMusic(combat.getFlag(MODULE_ID, "queueTrack")).data?.track;

  if ( queued ) {
    if ( !ambience.includes(queued) ) await queued.parent.stopSound(queued);
  } else if ( current?.track ) {
    if ( !ambience.includes(current.track) ) await current.playlist.stopSound(current.track);
  } else if ( current && !current.mix ) await current.playlist.stopAll();
  for ( const playlist of current?.playlists ?? [] ) await restorePlaylistMode(playlist);

  // Forget where this fight's paused tracks stopped, so the next fight starts them from the top.
  const references = [...createPriorityList(null, combat).keys()].map(c => c.music);
  for ( const queue of Object.values(combat.getFlag(MODULE_ID, "queues") ?? {}) ) references.push(...queue.order);
  const tracks = new Set(references.map(r => parseMusic(r).data?.track).filter(Boolean));
  for ( const track of tracks ) {
    if ( !ambience.includes(track) && Number.isFinite(track.pausedTime) && !track.playing ) {
      await track.update({pausedTime: null});
    }
  }

  for ( const sound of ambience ) await sound.update({playing: true});
  await setSetting("pausedAmbienceSounds", []);
  if ( clearFlags ) {
    await combat.update({flags: {[MODULE_ID]: {currentMusic: null, source: null, queueTrack: null, queues: null}}});
  }
  Hooks.callAll(HOOKS.musicChanged, "", null, combat);
}

/* -------------------------------------------- */
/*  Task queue                                  */
/* -------------------------------------------- */

let tasks = Promise.resolve();

/** Run playback changes one after the other, so that overlapping updates can't interleave. */
function enqueue(task) {
  const run = tasks.then(task);
  tasks = run.catch(error => console.error(`${MODULE_ID} |`, error));
  return run;
}

export const refreshTurnMusic = (combat = game.combat) => enqueue(() => refreshNow(combat));
const finishCombatMusic = (combat, options) => enqueue(() => withFade(() => finishNow(combat, options)));
const debouncedRefresh = foundry.utils.debounce(combat => refreshTurnMusic(combat), 100);

/* -------------------------------------------- */
/*  Previews                                    */
/* -------------------------------------------- */

/** Play resolved music from a config window. A mix previews one random track. */
export function previewMusic(data) {
  if ( data.track ) return data.playlist.playSound(data.track);
  if ( !data.mix ) return data.playlist.playAll();
  const track = pick(data.playlists.flatMap(p => p.sounds.contents));
  return track?.parent.playSound(track);
}

export async function stopPreview(data) {
  if ( data.track ) return data.playlist.stopSound(data.track);
  for ( const playlist of data.playlists ) await playlist.stopAll();
}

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

/** Restore playlists left shuffled by 14.1.0, unless a running combat still uses them. */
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
  Hooks.on(HOOKS.configChanged, () => {
    if ( game.user.isActiveGM && game.combat?.started ) debouncedRefresh(game.combat);
  });
}
