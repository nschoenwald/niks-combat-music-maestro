/**
 * Small stand-ins for the parts of Foundry that playback uses. Playlist methods follow Foundry 14.371's own code.
 */

export const MODULE_ID = "niks-combat-music-maestro";

const clone = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const isObject = value => !!value && (typeof value === "object") && !Array.isArray(value);

function merge(target, source) {
  for ( const [key, value] of Object.entries(source) ) {
    if ( isObject(value) ) target[key] = merge(isObject(target[key]) ? target[key] : {}, value);
    else target[key] = clone(value);
  }
  return target;
}

class Collection extends Map {
  get contents() { return [...this.values()]; }
  [Symbol.iterator]() { return this.values(); }
  find(fn) { return this.contents.find(fn); }
  filter(fn) { return this.contents.filter(fn); }
  map(fn) { return this.contents.map(fn); }
  some(fn) { return this.contents.some(fn); }
}

class Doc {
  constructor(id, flags = {}) {
    this.id = id;
    this.name = id;
    this.flags = {[MODULE_ID]: clone(flags)};
  }

  getFlag(scope, key) { return this.flags[scope]?.[key]; }
}

const hooks = new Map();
globalThis.Hooks = {
  on: (name, fn) => hooks.set(name, [...(hooks.get(name) ?? []), fn]),
  once: (name, fn) => hooks.set(name, [...(hooks.get(name) ?? []), fn]),
  callAll: (name, ...args) => (hooks.get(name) ?? []).forEach(fn => fn(...args))
};

/* Playlists. `sound` stands for this client's audio. */

export class PlaylistSound extends Doc {
  constructor(parent, id) {
    super(id);
    Object.assign(this, {parent, playing: false, pausedTime: null, volume: 1, position: 0, fades: [], loads: 0});
    const owner = this;
    this.sound = {
      playing: false,
      duration: 100,
      get currentTime() { return this.playing ? owner.position : undefined; },
      stop: ({fade} = {}) => {
        this.sound.playing = false;
        this.fades.push(["out", fade]);
      },
      fade: (_volume, {duration}) => this.fades.push(["in", duration])
    };
  }

  load() { this.loads++; }

  sync() {
    if ( !this.playing ) {
      if ( this.sound.playing ) this.sound.stop({fade: 0});
      return;
    }
    if ( this.sound.playing ) return;
    this.sound.playing = true;
    this.position = this.pausedTime ?? 0;
    this._onStart();
  }

  _onStart() { return this.parent._onSoundStart(this); }

  async update(data) { return this.parent.update({sounds: [{_id: this.id, ...data}]}); }

  /** The track reaches its end on this client. */
  async end() {
    this.sound.playing = false;
    return this.parent._onSoundEnd(this);
  }
}

export class Playlist extends Doc {
  constructor(id, {mode = 0, tracks = 3, combat = false} = {}) {
    super(id, {combat});
    this.mode = mode;
    this.sounds = new Collection();
    for ( let i = 0; i < tracks; i++ ) this.sounds.set(`${id}${i}`, new PlaylistSound(this, `${id}${i}`));
  }

  get playing() { return this.sounds.some(s => s.playing); }
  get playbackOrder() { return this.sounds.map(s => s.id); }

  testUserPermission(user) { return user.isGM; }

  _onUpdate() { for ( const sound of this.sounds ) sound.sync(); }
  _onSoundStart() {}
  async _onSoundEnd(sound) {
    if ( [0, 1].includes(this.mode) ) return this.playNext(sound.id);
    return this.update({sounds: [{_id: sound.id, playing: false, pausedTime: null}]});
  }

  async playNext(soundId) {
    const order = this.playbackOrder;
    const next = order[(order.indexOf(soundId) + 1) % order.length];
    return this.update({sounds: this.sounds.map(s => ({_id: s.id, playing: s.id === next, pausedTime: null}))});
  }

  async playAll() {
    if ( this.mode === -1 ) return;
    const first = this.playbackOrder[0];
    return this.update({sounds: this.sounds.map(s => ({_id: s.id, playing: (this.mode === 2) || (s.id === first)}))});
  }

  async playSound(sound) {
    return this.update({sounds: this.sounds.map(s => ({_id: s.id, playing: s === sound, pausedTime: null}))});
  }

  async stopAll() { return this.update({sounds: this.sounds.map(s => ({_id: s.id, playing: false}))}); }

  async update(data, options = {}) {
    await tick();
    applyPlaylist({_id: this.id, ...data}, options);
  }
}

class Playlists {
  #prior = null;
  async _onChangeScene(scene) {
    const prior = this.#prior;
    this.#prior = scene?.playlist?.id ?? null;
    if ( prior ) await game.playlists.get(prior).stopAll();
    if ( scene?.playlistSound ) await scene.playlistSound.update({playing: true});
    else if ( scene?.playlist ) await scene.playlist.playAll();
  }
}

function applyPlaylist({_id, sounds = [], flags}, options) {
  const playlist = game.playlists.get(_id);
  let changed = false;
  for ( const {_id: id, ...data} of sounds ) {
    const sound = playlist.sounds.get(id);
    for ( const [key, value] of Object.entries(data) ) {
      if ( sound[key] === value ) continue;
      sound[key] = value;
      changed = true;
    }
  }
  if ( flags ) merge(playlist.flags, flags);
  if ( changed ) playlist._onUpdate({sounds}, options, "gm");
  Hooks.callAll("updatePlaylist", playlist, {flags}, options);
}

/* Combat */

export class Token extends Doc {
  constructor(id, flags, {hp = 10, hidden = false} = {}) {
    super(id, flags);
    this.hidden = hidden;
    this.hp = hp;
  }

  getBarAttribute() { return {value: this.hp, max: 10}; }
}

export class Combat extends Doc {
  constructor(id, tokens = [], {active = true, flags = {}} = {}) {
    super(id, flags);
    this.active = active;
    this.round = 1;
    this.turn = 0;
    this.combatants = tokens.map(token => ({token, tokenId: token.id, actor: {}, isDefeated: false, hidden: false}));
  }

  get started() { return this.round > 0; }
  get combatant() { return this.combatants[this.turn]; }

  async update(data) {
    if ( !game.combats.has(this.id) ) throw new Error("This combat was deleted");
    await tick();
    applyCombat({_id: this.id, ...data});
  }
}

function applyCombat({_id, flags, ...data}) {
  const combat = game.combats.get(_id);
  Object.assign(combat, data);
  if ( flags ) merge(combat.flags, flags);
  Hooks.callAll("updateCombat", combat, {flags, ...data});
}

/* Database, settings, globals */

const tick = () => new Promise(resolve => setTimeout(resolve));
export const stats = {batches: 0, failBatch: false};
const values = {};
const stored = new Map();

function applySetting(key, value) {
  stored.set(key, {id: key, value});
  Hooks.callAll(`${MODULE_ID}.playbackChanged`);
}

async function modifyBatch(operations) {
  await tick();
  if ( stats.failBatch ) return []; // Foundry reports failed batches as a notification, not as an exception.
  stats.batches++;
  for ( const {action, documentName, updates, data, ...options} of clone(operations) ) {
    if ( documentName === "Setting" ) {
      if ( action === "create" ) applySetting(data[0].key, data[0].value);
      else applySetting(updates[0]._id, updates[0].value);
    }
    else if ( documentName === "Combat" ) updates.forEach(applyCombat);
    else updates.forEach(update => applyPlaylist(update, options));
  }
}

const getProperty = (object, path) => path.split(".").reduce((o, key) => o?.[key], object);
const gm = {id: "gm", isGM: true, isActiveGM: true};
globalThis.foundry = {
  documents: {Playlist, PlaylistSound, collections: {Playlists}, modifyBatch},
  utils: {
    getProperty,
    getDocumentClass: () => Token,
    debounce: (fn, ms) => {
      let timer;
      return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), ms);
      };
    }
  }
};
globalThis.CONST = {PLAYLIST_MODES: {DISABLED: -1, SEQUENTIAL: 0, SHUFFLE: 1, SIMULTANEOUS: 2}};
globalThis.CONFIG = {Playlist: {autoPreloadSeconds: 20}, specialStatusEffects: {DEFEATED: "dead"}};
Number.isNumeric = value => Number.isFinite(Number(value));
globalThis.game = {
  user: gm,
  users: {activeGM: gm},
  modules: new Map(),
  scenes: {active: null},
  i18n: {format: (key, data) => `${key} ${JSON.stringify(data)}`, localize: key => key},
  settings: {
    get: (_scope, key) => {
      const document = stored.get(`${MODULE_ID}.${key}`);
      return document ? JSON.parse(document.value) : values[key];
    },
    set: async (_scope, key, value) => {
      await tick();
      if ( key === "playback" ) applySetting(`${MODULE_ID}.${key}`, JSON.stringify(value));
      else values[key] = clone(value);
    },
    storage: new Map([["world", {getSetting: key => stored.get(key)}]])
  }
};

/** Start a fresh world. */
export function setupWorld(playlists, combats = [], settings = {}) {
  Object.assign(values, {
    enabled: true, pauseAmbience: true, pauseTrack: true, shufflePlaylists: true, combatFade: 2, ignoreDefeated: true,
    ignoreHidden: false, combatPlaylistMode: "pick", defaultPlaylist: "", pausedAmbienceSounds: [], debugLogging: false,
    playback: {}, ...settings
  });
  stored.clear();
  Object.assign(stats, {batches: 0, failBatch: false});
  game.playlists = new Collection(playlists.map(p => [p.id, p]));
  game.combats = new Collection(combats.map(c => [c.id, c]));
  game.playlistCollection = new Playlists();
}

export function deleteCombat(combat) {
  game.combats.delete(combat.id);
  Hooks.callAll("deleteCombat", combat);
}

/** The ids of all playing tracks. */
export const playing = () => game.playlists.contents.flatMap(p => p.sounds.filter(s => s.playing).map(s => s.id));
