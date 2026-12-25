/**
 * Nik's Combat Music Maestro: playing the music.
 *
 * The hidden world setting `playback` is the single record of what the module is playing (see `getPlayback`). `syncNow`
 * works out what should play, compares it with that record, and sends all changes as one batch: either everything
 * changes or nothing does. Only the active GM's client does this, one task at a time.
 *
 * Except for whole simultaneous playlists, everything plays from a queue (see `queue.js`), stored per combat and music
 * in the combat flag `queues`. The tracks stay in their own playlists.
 */

import { FADE_OPTION, HOOKS, MODULE_ID, QUERY_PLAYBACK, debugLog } from "./constants.js";
import {
  buildPass, chooseWinner, findSound, isSequential, isSimultaneous, parseMusic, stringifyMusic
} from "./music.js";
import { advanceQueue, createQueue, currentTrack, followingTrack } from "./queue.js";
import { getSetting, isModuleEnabled } from "./settings.js";

/* -------------------------------------------- */
/*  State                                       */
/* -------------------------------------------- */

const IDLE = {combatId: null, music: "", source: null, track: "", next: "", serial: 0, ambience: []};

/**
 * What the module is playing right now.
 * @returns {{
 *   combatId: string|null,     The combat that owns the music.
 *   music: string,             The winning music reference, "" when idle.
 *   source: string|null,       Where it came from.
 *   track: string,             The queue's current track, "" for simultaneous playlists.
 *   next: string,              The track after it, for preloading.
 *   serial: number,            Goes up with every change, so that outdated reports are recognized.
 *   ambience: {ref: string, time: number|null}[]   Paused sounds to resume afterwards.
 * }}
 */
export const getPlayback = () => ({...IDLE, ...getSetting("playback")});

/** Is this the current track of the running queue? */
export function isQueueTrack(sound) {
  const {music, track} = getPlayback();
  return !!music && !!track && !!sound && (stringifyMusic(sound) === track);
}

/** While combat music plays with Pause Ambience on, a newly activated scene must not start its own playlist. */
export const holdsAmbience = () => !!getPlayback().music && getSetting("pauseAmbience");

const getQueue = (combat, music) => combat?.getFlag(MODULE_ID, "queues")?.[music] ?? null;

/* -------------------------------------------- */
/*  Changes                                     */
/* -------------------------------------------- */

/** Collects what has to start and stop. The last call for a sound wins. */
class SoundChanges {
  #changes = new Map();

  stop(sound, time = null) {
    this.#changes.set(sound, {playing: false, pausedTime: time});
  }

  /** Start a sound. One that is playing already just continues. */
  play(sound, time = null) {
    if ( sound.playing ) this.#changes.delete(sound);
    else this.#changes.set(sound, {playing: true, pausedTime: time});
  }

  /** Start a queue's track. Sequential playlists play one track at a time. */
  playTrack(sound, time = null) {
    if ( isSequential(sound.parent) ) {
      for ( const other of sound.parent.sounds ) {
        if ( (other !== sound) && other.playing && !this.#changes.has(other) ) this.stop(other);
      }
    }
    this.play(sound, time);
  }

  /** The changes as playlist updates. */
  toUpdates() {
    const updates = [];
    for ( const playlist of new Set([...this.#changes.keys()].map(s => s.parent)) ) {
      const isPlaying = sound => this.#changes.get(sound)?.playing ?? sound.playing;
      updates.push({
        _id: playlist.id,
        playing: playlist.sounds.some(isPlaying),
        sounds: playlist.sounds.filter(s => this.#changes.has(s)).map(s => ({_id: s.id, ...this.#changes.get(s)}))
      });
    }
    return updates;
  }
}

function settingOperation(state) {
  const key = `${MODULE_ID}.playback`;
  const value = JSON.stringify(state);
  const stored = game.settings.storage.get("world").getSetting(key);
  if ( stored ) return {action: "update", documentName: "Setting", updates: [{_id: stored.id, value}]};
  return {action: "create", documentName: "Setting", data: [{key, value}]};
}

/**
 * Write everything at once. The state comes first, so that clients know it before their sounds change.
 * @param {object} state                  The new playback state.
 * @param {object} [options]
 * @param {SoundChanges} [options.sounds]
 * @param {Array<[Combat, string, object]>} [options.queues]  Combat, music reference and queue.
 * @param {number} [options.fade]         Crossfade in ms, applied by every client. 0 keeps Foundry's own fades.
 */
function commit(state, {sounds, queues = [], fade = 0} = {}) {
  const operations = [settingOperation(state)];
  const combats = new Map();
  for ( const [combat, music, queue] of queues ) {
    if ( !game.combats.has(combat.id) ) continue;
    if ( !combats.has(combat) ) combats.set(combat, {});
    combats.get(combat)[music] = queue;
  }
  if ( combats.size ) {
    operations.push({
      action: "update",
      documentName: "Combat",
      updates: [...combats].map(([combat, entries]) => ({_id: combat.id, flags: {[MODULE_ID]: {queues: entries}}})),
      render: false
    });
  }
  const updates = sounds?.toUpdates() ?? [];
  if ( updates.length ) operations.push({action: "update", documentName: "Playlist", updates, [FADE_OPTION]: fade});
  return foundry.documents.modifyBatch(operations);
}

/** The crossfade between ambience and combat music, in ms. */
const combatFade = () => Math.round((getSetting("combatFade") ?? 0) * 1000);

/* -------------------------------------------- */
/*  Playback                                    */
/* -------------------------------------------- */

/** The combat that owns the music: an active one if possible, and no change without a reason. */
function chooseCombat(state) {
  const started = game.combats.filter(c => c.started);
  const active = started.filter(c => c.active);
  const pool = active.length ? active : started;
  return pool.find(c => c.id === state.combatId) ?? pool[0] ?? null;
}

/** What should play now, or null for no combat music. */
function resolveTarget(state) {
  const combat = isModuleEnabled() ? chooseCombat(state) : null;
  const winner = combat && chooseWinner(combat, state);
  if ( !winner ) return null;
  return {combat, ...winner, data: parseMusic(winner.music).data};
}

/** Everything playing as part of the current music, including tracks somebody picked from the same playlists. */
function currentSounds(state) {
  const track = findSound(state.track);
  const sounds = new Set(track?.playing ? [track] : []);
  const data = parseMusic(state.music).data;

  // Without Pause Ambience, other playlists of a mix may be playing ambience.
  const own = getSetting("pauseAmbience") || (data && isSimultaneous(data));
  const playlists = own ? (data?.playlists ?? []) : (track ? [track.parent] : []);
  for ( const playlist of playlists ) {
    if ( !isSequential(playlist) && !(data && isSimultaneous(data)) ) continue;
    for ( const sound of playlist.sounds ) if ( sound.playing ) sounds.add(sound);
  }
  return sounds;
}

/** Stop the current music. Returns its queue with the position to continue at. */
function stopCurrent(state, sounds) {
  const track = findSound(state.track);
  const time = track?.playing && getSetting("pauseTrack") ? (track.sound?.currentTime ?? null) : null;
  for ( const sound of currentSounds(state) ) {
    const reference = stringifyMusic(sound);
    sounds.stop(sound, state.ambience.find(a => a.ref === reference)?.time ?? null);
  }
  const combat = game.combats.get(state.combatId);
  const queue = getQueue(combat, state.music);
  return combat?.started && queue ? [[combat, state.music, {...queue, time}]] : [];
}

function captureAmbience() {
  if ( !getSetting("pauseAmbience") ) return [];
  return game.playlists.contents.flatMap(p => p.sounds.filter(s => s.playing))
    .map(s => ({ref: stringifyMusic(s), time: s.sound?.currentTime ?? null}));
}

/** Pick up the music's queue, or start one. Ambience that belongs to the music leads over. */
function openQueue({combat, music, data}, ambience) {
  const pass = avoid => buildPass(data, avoid);
  const tracks = new Set(pass());
  const saved = getQueue(combat, music);
  const lead = ambience.find(a => tracks.has(a.ref) && (!saved || findSound(a.ref)?.playing));
  if ( lead ) return {...createQueue(pass, lead.ref), time: lead.time};
  if ( !saved ) return createQueue(pass);
  if ( tracks.has(currentTrack(saved)) ) return {...saved, time: getSetting("pauseTrack") ? saved.time ?? null : null};
  return advanceQueue(saved, pass, r => !!findSound(r)) ?? createQueue(pass);
}

async function switchMusic(state, target) {
  const {combat, music, source, data} = target;
  const sounds = new SoundChanges();
  const starting = !state.music;
  let {ambience} = state;
  let queues = [];
  if ( starting ) {
    const captured = captureAmbience();
    const references = new Set(captured.map(a => a.ref));
    ambience = [...ambience.filter(a => !references.has(a.ref)), ...captured];
    for ( const {ref, time} of captured ) sounds.stop(findSound(ref), time);
  }
  else queues = stopCurrent(state, sounds);

  const next = {combatId: combat.id, music, source, track: "", next: "", serial: state.serial + 1, ambience};
  if ( isSimultaneous(data) ) for ( const sound of data.playlist.sounds ) sounds.play(sound);
  else {
    const queue = openQueue(target, ambience);
    next.track = currentTrack(queue);
    next.next = followingTrack(queue);
    sounds.playTrack(findSound(next.track), queue.time);
    queues.push([combat, music, {...queue, time: null}]);
  }
  debugLog("Playing", next);
  return commit(next, {sounds, queues, fade: starting ? combatFade() : 0});
}

/** Stop the combat music and bring the ambience back. */
async function finishMusic(state) {
  const sounds = new SoundChanges();
  const queues = stopCurrent(state, sounds);
  for ( const {ref, time} of state.ambience ) {
    const sound = findSound(ref);
    if ( sound ) sounds.play(sound, time);
  }
  debugLog("Combat music finished", state);
  return commit({...IDLE, serial: state.serial + 1}, {sounds, queues, fade: combatFade()});
}

/** Move the queue on. Several clients can report the same track, so only a report with the current serial counts. */
async function advanceNow(serial, direction = 1) {
  const state = getPlayback();
  if ( !game.user.isActiveGM || (state.serial !== serial) || !state.track ) return;
  const combat = game.combats.get(state.combatId);
  const {data} = parseMusic(state.music);
  if ( !combat || !data ) return syncNow();

  // The queue is missing if the music was handed over from another combat.
  const pass = avoid => buildPass(data, avoid);
  const saved = getQueue(combat, state.music) ?? createQueue(pass, state.track);
  const queue = advanceQueue(saved, pass, r => !!findSound(r), direction);
  if ( !queue ) return;

  const previous = findSound(state.track);
  const upcoming = findSound(currentTrack(queue));
  const next = {...state, track: currentTrack(queue), next: followingTrack(queue), serial: serial + 1};
  const queues = [[combat, state.music, queue]];
  let sounds = new SoundChanges();
  if ( previous ) sounds.stop(previous);
  if ( previous && (previous === upcoming) ) {
    // Starting the same track again needs two steps, or nothing would change.
    await commit(next, {sounds, queues});
    sounds = new SoundChanges();
    sounds.playTrack(upcoming);
    return commit(next, {sounds});
  }
  sounds.playTrack(upcoming);
  return commit(next, {sounds, queues});
}

/**
 * Bring the music in line with the combat. While the same music keeps winning, this leaves the sounds alone, so a GM can
 * stop a track or pick another one in the sidebar.
 */
async function syncNow() {
  if ( !game.user.isActiveGM ) return;
  const state = getPlayback();
  const target = resolveTarget(state);
  if ( !target ) return state.music || state.ambience.length ? finishMusic(state) : undefined;
  if ( target.music !== state.music ) return switchMusic(state, target);

  if ( (target.source !== state.source) || (target.combat.id !== state.combatId) ) {
    await commit({...state, source: target.source, combatId: target.combat.id});
  }
  if ( state.track && !findSound(state.track) ) return advanceNow(state.serial);
  if ( isSimultaneous(target.data) && !target.data.playlist.playing ) {
    const sounds = new SoundChanges();
    for ( const sound of target.data.playlist.sounds ) sounds.play(sound);
    return commit(getPlayback(), {sounds});
  }
}

/**
 * A scene was activated during a fight. Its playlist takes the place of the previous scene's in the paused ambience.
 * @param {{playlistId: string|null, soundId: string|null}} prior
 * @param {{playlistId: string|null, soundId: string|null}} next
 */
async function changeSceneNow(prior, next) {
  const state = getPlayback();
  if ( !game.user.isActiveGM || !holdsAmbience() ) return;
  const sounds = new SoundChanges();
  let {ambience} = state;
  if ( (prior.playlistId !== next.playlistId) || (prior.soundId !== next.soundId) ) {
    const isPrior = ({ref}) => (prior.soundId ? ref === `${prior.playlistId}.${prior.soundId}`
      : ref.startsWith(`${prior.playlistId}.`));
    for ( const entry of ambience.filter(isPrior) ) {
      const sound = findSound(entry.ref);
      if ( sound && !sound.playing ) sounds.stop(sound);
    }
    ambience = ambience.filter(a => !isPrior(a));
    for ( const ref of sceneTracks(next) ) if ( !ambience.some(a => a.ref === ref) ) ambience.push({ref, time: null});
  }

  // Foundry stops the previous scene's playlist, even if the combat music comes from it.
  const track = findSound(state.track);
  if ( track && !track.playing && (track.parent.id === prior.playlistId) ) sounds.playTrack(track);
  return commit({...state, ambience}, {sounds});
}

/** The tracks Foundry would start for a scene. */
function sceneTracks({playlistId, soundId}) {
  const playlist = game.playlists.get(playlistId);
  if ( !playlist?.sounds.size ) return [];
  if ( soundId ) return playlist.sounds.has(soundId) ? [`${playlistId}.${soundId}`] : [];
  if ( isSequential(playlist) ) return [`${playlistId}.${playlist.playbackOrder[0]}`];
  if ( playlist.mode === CONST.PLAYLIST_MODES.DISABLED ) return [];
  return playlist.sounds.contents.map(stringifyMusic);
}

/* -------------------------------------------- */
/*  Task queue                                  */
/* -------------------------------------------- */

let tasks = Promise.resolve();

/** Run playback changes one after the other, so that overlapping updates can't interleave. Errors are logged. */
export function enqueue(task) {
  tasks = tasks.then(task).catch(error => console.error(`${MODULE_ID} |`, error));
  return tasks;
}

export const syncMusic = () => enqueue(syncNow);
export const syncMusicSoon = foundry.utils.debounce(syncMusic, 100);

/* -------------------------------------------- */
/*  Requests from any client                    */
/* -------------------------------------------- */

const ACTIONS = {
  advance: {
    // Only users who own the playlist can move its queue.
    allowed: user => !!findSound(getPlayback().track)?.parent.testUserPermission(user, "OWNER"),
    run: ({serial, direction}) => advanceNow(serial, direction === -1 ? -1 : 1)
  },
  scene: {
    allowed: user => user.isGM,
    run: ({prior, next}) => changeSceneNow(prior, next)
  }
};

/** Handle a request on the active GM's client. */
export async function onPlaybackQuery(request, {user}) {
  const action = ACTIONS[request?.action];
  if ( !game.user.isActiveGM || !action?.allowed(user) ) return false;
  await enqueue(() => action.run(request));
  return true;
}

function sendRequest(request) {
  if ( game.user.isActiveGM ) return enqueue(() => ACTIONS[request.action].run(request));
  return game.users.activeGM?.query(QUERY_PLAYBACK, request);
}

/** The queue's current track ended, or someone pressed skip. */
export const requestAdvance = (direction = 1) => sendRequest({
  action: "advance", serial: getPlayback().serial, direction
});

export const requestSceneChange = (prior, next) => sendRequest({action: "scene", prior, next});

/** Schedule loading the queue's next track, in place of Foundry's next track of the same playlist. */
export function preloadQueueNext(sound) {
  const seconds = CONFIG.Playlist.autoPreloadSeconds;
  const duration = sound.sound?.duration;
  if ( !Number.isNumeric(seconds) || !Number.isFinite(duration) ) return;
  clearTimeout(sound._preloadTimer);
  sound._preloadTimer = setTimeout(() => {
    const next = findSound(getPlayback().next);
    if ( sound.playing && isQueueTrack(sound) && (next !== sound) ) next?.load();
  }, Math.max(0, (duration - seconds) * 1000));
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

const startedCombats = () => game.combats.filter(c => c.started);

function onUpdateCombat(combat, changed) {
  if ( !game.user.isActiveGM ) return;
  if ( ("round" in changed) || ("active" in changed) ) {
    syncMusic();

    // A combat that was reset starts from the top next time.
    if ( !combat.started && combat.getFlag(MODULE_ID, "queues") ) {
      enqueue(() => (game.combats.has(combat.id) ? combat.update({flags: {[MODULE_ID]: {queues: null}}}) : null));
    }
  }
  const flags = changed.flags?.[MODULE_ID];
  if ( flags && ["music", "priority", "override"].some(key => key in flags) ) syncMusicSoon();
}

function onUpdateToken(token, changed) {
  const relevant = ["delta", "actorId", "actorLink", "bar1", "bar2", "hidden"].some(key => key in changed)
    || (changed.flags && (MODULE_ID in changed.flags));
  if ( !relevant || !game.user.isActiveGM ) return;
  if ( startedCombats().some(c => c.combatants.some(x => x.tokenId === token.id)) ) syncMusicSoon();
}

function isFighting(actor) {
  return startedCombats().some(c => c.combatants.some(x => (x.actor === actor)
    || (!!actor.token && (actor.token.id === x.tokenId))));
}

function onUpdateActor(actor, changed) {
  if ( game.user.isActiveGM && ("system" in changed) && isFighting(actor) ) syncMusicSoon();
}

function onChangeEffect(effect) {
  if ( !game.user.isActiveGM || !effect.statuses?.has(CONFIG.specialStatusEffects.DEFEATED) ) return;
  const actor = effect.target ?? effect.parent;
  if ( actor?.documentName === "Actor" && isFighting(actor) ) syncMusicSoon();
}

let announced = "";

/** Runs on every client whenever the playback state changes. */
export function onPlaybackChange() {
  const {music, source, combatId} = getPlayback();
  const key = `${combatId}|${source}|${music}`;
  if ( key === announced ) return;
  announced = key;
  Hooks.callAll(HOOKS.musicChanged, music, source, game.combats.get(combatId) ?? null);
}

export function registerPlaybackHooks() {
  const soon = () => {
    if ( game.user.isActiveGM ) syncMusicSoon();
  };
  Hooks.on("updateCombat", onUpdateCombat);
  Hooks.on("deleteCombat", () => syncMusic());
  Hooks.on("combatTurnChange", soon);
  Hooks.on("createCombatant", soon);
  Hooks.on("deleteCombatant", soon);
  Hooks.on("updateCombatant", (_combatant, changed) => {
    if ( ("defeated" in changed) || ("hidden" in changed) ) soon();
  });
  Hooks.on("updateToken", onUpdateToken);
  Hooks.on("updateActor", onUpdateActor);
  for ( const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) Hooks.on(hook, onChangeEffect);
  Hooks.on("updatePlaylist", (_playlist, changed) => {
    if ( changed.flags && (MODULE_ID in changed.flags) ) soon();
  });
  Hooks.on("deletePlaylist", soon);
  Hooks.on("deletePlaylistSound", soon);
  Hooks.on(HOOKS.enabledChanged, () => syncMusic());
  Hooks.on(HOOKS.configChanged, soon);
}
