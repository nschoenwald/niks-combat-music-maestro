/**
 * Run with `node --test tests/*.test.mjs` (Node 22.7 or newer).
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { Combat, MODULE_ID, Playlist, Token, deleteCombat, playing, setupWorld, stats } from "./foundry-stub.mjs";

const {migrateWorld} = await import("../scripts/migration.js");
const {enqueue, getPlayback, onPlaybackQuery, registerPlaybackHooks, syncMusic} = await import("../scripts/playback.js");
const {registerWrappers} = await import("../scripts/wrappers.js");
registerPlaybackHooks();
registerWrappers();

const rule = (music, extra = {}) => ({active: true, musicList: [[music, 100]], priority: 10, ...extra});
const settle = () => syncMusic();
const debounced = () => new Promise(resolve => setTimeout(resolve, 130)).then(settle);
const track = id => game.playlists.contents.flatMap(p => p.sounds.contents).find(s => s.id === id);

/** Ambience playlist "amb" with its first track playing at 42 seconds. */
async function ambience() {
  const playlist = new Playlist("amb", {tracks: 2});
  return playlist;
}

async function startAmbience() {
  await track("amb0").update({playing: true});
  track("amb0").position = 42;
}

test("ambience pauses for the fight and resumes at its position, with a crossfade", async () => {
  const combat = new Combat("c", []);
  setupWorld([await ambience(), new Playlist("fight", {combat: true})], [combat]);
  await startAmbience();
  await settle();
  assert.equal(playing().length, 1);
  assert.match(playing()[0], /^fight/);
  assert.deepEqual(track("amb0").fades, [["out", 2000]]);
  assert.deepEqual(track(playing()[0]).fades, [["in", 2000]]);
  assert.equal(stats.batches, 1, "a combat start is one batch");

  deleteCombat(combat);
  await settle();
  assert.deepEqual(playing(), ["amb0"]);
  assert.equal(track("amb0").position, 42);
  assert.equal(getPlayback().music, "");
});

test("a single track repeats and leaves nothing behind", async () => {
  const combat = new Combat("c", [new Token("boss", rule("boss.boss0", {turnOnly: true})), new Token("pc")]);
  setupWorld([await ambience(), new Playlist("boss"), new Playlist("fight", {combat: true})], [combat]);
  await startAmbience();
  await settle();
  assert.deepEqual(playing(), ["boss0"]);
  await track("boss0").end();
  assert.deepEqual(playing(), ["boss0"]);
  assert.equal(track("boss0").sound.playing, true, "it really starts again");

  combat.turn = 1;
  await settle();
  assert.equal(playing().length, 1);
  assert.match(playing()[0], /^fight/);
  deleteCombat(combat);
  await settle();
  assert.deepEqual(playing(), ["amb0"]);
});

test("tracks somebody picked from the same playlist stop with the music", async () => {
  const combat = new Combat("c", []);
  setupWorld([await ambience(), new Playlist("fight", {combat: true})], [combat]);
  await startAmbience();
  await settle();
  const other = game.playlists.get("fight").sounds.find(s => !s.playing);
  await other.parent.playSound(other);
  await settle();
  assert.deepEqual(playing(), [other.id], "the choice stays while the music doesn't change");
  deleteCombat(combat);
  await settle();
  assert.deepEqual(playing(), ["amb0"]);
});

test("turn-only music without an alternative gives way to the ambience, and continues next turn", async () => {
  const combat = new Combat("c", [new Token("boss", rule("boss", {turnOnly: true})), new Token("pc")]);
  setupWorld([await ambience(), new Playlist("boss")], [combat]);
  await startAmbience();
  await settle();
  const [first] = playing();
  track(first).position = 17;
  combat.turn = 1;
  await settle();
  assert.deepEqual(playing(), ["amb0"]);
  combat.turn = 0;
  await settle();
  assert.deepEqual(playing(), [first]);
  assert.equal(track(first).position, 17);
});

test("a refresh requested just before the combat is deleted doesn't restart the music", async () => {
  const combat = new Combat("c", [new Token("boss", rule("boss.boss0"))]);
  setupWorld([new Playlist("boss")], [combat]);
  await settle();
  Hooks.callAll("combatTurnChange", combat);
  deleteCombat(combat);
  await debounced();
  assert.deepEqual(playing(), []);
});

test("with two combats, the active one owns the music and ending one hands over", async () => {
  const one = new Combat("one", [new Token("a", rule("p"))]);
  const two = new Combat("two", [new Token("b", rule("q"))], {active: false});
  setupWorld([await ambience(), new Playlist("p"), new Playlist("q")], [one, two]);
  await startAmbience();
  await settle();
  assert.match(playing().join(), /^p\d$/);
  one.active = false;
  await two.update({active: true});
  await settle();
  assert.match(playing().join(), /^q\d$/);
  deleteCombat(two);
  await settle();
  assert.match(playing().join(), /^p\d$/);
  deleteCombat(one);
  await settle();
  assert.deepEqual(playing(), ["amb0"]);
});

test("the same music simply continues when another combat takes over", async () => {
  const one = new Combat("one", []);
  const two = new Combat("two", [], {active: false});
  setupWorld([new Playlist("fight", {combat: true})], [one, two]);
  await settle();
  const before = playing();
  deleteCombat(one);
  await settle();
  assert.deepEqual(playing(), before);
  assert.equal(getPlayback().combatId, "two");
  await track(before[0]).end();
  assert.equal(playing().length, 1);
  assert.notDeepEqual(playing(), before);
});

test("a failed write changes nothing, and the next one catches up", async () => {
  const combat = new Combat("c", []);
  setupWorld([await ambience(), new Playlist("fight", {combat: true})], [combat]);
  await startAmbience();
  stats.failBatch = true;
  await settle();
  assert.deepEqual(playing(), ["amb0"]);
  assert.equal(getPlayback().music, "");
  stats.failBatch = false;
  await settle();
  assert.match(playing().join(), /^fight\d$/);
});

test("empty and soundboard playlists can't win", async () => {
  const combat = new Combat("c", []);
  const silent = [new Playlist("empty", {tracks: 0, combat: true}), new Playlist("board", {mode: -1, combat: true})];
  setupWorld([await ambience(), ...silent], [combat], {defaultPlaylist: "empty"});
  await startAmbience();
  await settle();
  assert.deepEqual(playing(), ["amb0"]);
});

test("a second report of the same track end is ignored", async () => {
  const combat = new Combat("c", []);
  setupWorld([new Playlist("solo", {tracks: 1, combat: true})], [combat]);
  await settle();
  const {serial} = getPlayback();
  const user = {isGM: true};
  await Promise.all([1, 2].map(() => onPlaybackQuery({action: "advance", serial, direction: 1}, {user})));
  assert.equal(getPlayback().serial, serial + 1);
  assert.deepEqual(playing(), ["solo0"]);
  const player = await onPlaybackQuery({action: "advance", serial: serial + 1}, {user: {isGM: false}});
  assert.equal(player, false, "players can't move the queue");
});

test("a track change is one batch, and every track plays once per pass", async () => {
  const combat = new Combat("c", []);
  setupWorld([new Playlist("a", {combat: true, tracks: 2}), new Playlist("b", {combat: true})], [combat],
    {combatPlaylistMode: "combine"});
  await settle();
  const heard = [...playing()];
  while ( heard.length < 10 ) {
    const {batches} = stats;
    await track(playing()[0]).end();
    assert.equal(stats.batches, batches + 1);
    assert.equal(playing().length, 1);
    assert.notEqual(playing()[0], heard.at(-1));
    heard.push(playing()[0]);
  }
  assert.equal(new Set(heard.slice(0, 5)).size, 5);
  assert.equal(new Set(heard.slice(5)).size, 5);
});

test("without shuffle, a playlist starts on its first track and keeps its order", async () => {
  const combat = new Combat("c", []);
  setupWorld([new Playlist("fight", {combat: true})], [combat], {shufflePlaylists: false});
  await settle();
  const heard = [];
  for ( let i = 0; i < 4; i++ ) {
    heard.push(...playing());
    await track(playing()[0]).end();
  }
  assert.deepEqual(heard, ["fight0", "fight1", "fight2", "fight0"]);
});

test("ambience from the combat playlist continues without a break", async () => {
  const combat = new Combat("c", []);
  const fight = new Playlist("fight", {combat: true});
  setupWorld([fight], [combat]);
  await track("fight1").update({playing: true});
  track("fight1").position = 30;
  await settle();
  assert.deepEqual(playing(), ["fight1"]);
  assert.deepEqual(track("fight1").fades, []);
  await track("fight1").end();
  assert.equal(playing().length, 1);
  deleteCombat(combat);
  await settle();
  assert.deepEqual(playing(), ["fight1"]);
  assert.equal(track("fight1").position, 30);
});

test("defeated and hidden combatants don't compete", async () => {
  const combat = new Combat("c", [new Token("boss", rule("boss"), {hp: 0}), new Token("spy", rule("spy"), {hidden: true})]);
  setupWorld([new Playlist("boss"), new Playlist("spy"), new Playlist("fight", {combat: true})], [combat],
    {ignoreHidden: true});
  await settle();
  assert.match(playing().join(), /^boss\d$/);
  combat.combatants[0].isDefeated = true;
  Hooks.callAll("updateCombatant", combat.combatants[0], {defeated: true});
  await debounced();
  assert.match(playing().join(), /^fight\d$/);
  combat.combatants[1].token.hidden = false;
  Hooks.callAll("updateToken", combat.combatants[1].token, {hidden: false});
  await debounced();
  assert.match(playing().join(), /^spy\d$/);
});

test("HP changes count for a combat that isn't being viewed", async () => {
  const boss = new Token("boss", {active: true, musicList: [["calm", 100], ["angry", 50]], priority: 10});
  const combat = new Combat("c", [boss]);
  setupWorld([new Playlist("calm"), new Playlist("angry")], [combat]);
  game.combat = null;
  await settle();
  assert.match(playing().join(), /^calm\d$/);
  boss.hp = 3;
  Hooks.callAll("updateActor", combat.combatants[0].actor, {system: {}});
  await debounced();
  assert.match(playing().join(), /^angry\d$/);
});

test("activating a scene in a fight changes the ambience that comes back", async () => {
  const combat = new Combat("c", []);
  const town = new Playlist("town");
  setupWorld([await ambience(), town, new Playlist("fight", {combat: true})], [combat]);
  const changeScene = async playlist => {
    const scene = {active: true, playlist, playlistSound: null};
    await game.playlistCollection._onChangeScene(scene);
    Hooks.callAll("updateScene", scene, {active: true});
  };
  await changeScene(game.playlists.get("amb"));
  assert.deepEqual(playing(), ["amb0"]);
  await settle();
  await changeScene(town);
  assert.match(playing().join(), /^fight\d$/);
  deleteCombat(combat);
  await settle();
  assert.deepEqual(playing(), ["town0"]);
});

test("an override plays until it's cleared", async () => {
  const combat = new Combat("c", []);
  setupWorld([new Playlist("boss"), new Playlist("fight", {combat: true})], [combat]);
  await settle();
  await combat.update({flags: {[MODULE_ID]: {override: {music: "boss.boss2", source: "macro"}}}});
  await debounced();
  assert.deepEqual(playing(), ["boss2"]);
  await combat.update({flags: {[MODULE_ID]: {override: null}}});
  await debounced();
  assert.match(playing().join(), /^fight\d$/);
});

test("a stopped track stays stopped, and turning the module off brings the ambience back", async () => {
  const combat = new Combat("c", []);
  setupWorld([await ambience(), new Playlist("fight", {combat: true})], [combat]);
  await startAmbience();
  await settle();
  await game.playlists.get("fight").stopAll();
  await settle();
  assert.deepEqual(playing(), []);
  await game.settings.set(MODULE_ID, "enabled", false);
  await settle();
  assert.deepEqual(playing(), ["amb0"]);
});

test("a deleted track is skipped", async () => {
  const combat = new Combat("c", []);
  const fight = new Playlist("fight", {combat: true});
  setupWorld([fight], [combat]);
  await settle();
  const [gone] = playing();
  fight.sounds.delete(gone);
  Hooks.callAll("deletePlaylistSound");
  await debounced();
  assert.equal(playing().length, 1);
  assert.notEqual(playing()[0], gone);
});

test("simultaneous playlists play all their tracks", async () => {
  const combat = new Combat("c", []);
  setupWorld([await ambience(), new Playlist("layers", {mode: 2, combat: true})], [combat]);
  await startAmbience();
  await settle();
  assert.equal(playing().length, 3);
  await track("layers0").end();
  await settle();
  assert.equal(playing().length, 2);
  deleteCombat(combat);
  await settle();
  assert.deepEqual(playing(), ["amb0"]);
});

test("resetting a combat stops the music and forgets its queue", async () => {
  const combat = new Combat("c", []);
  setupWorld([new Playlist("fight", {combat: true})], [combat]);
  await settle();
  await combat.update({round: 0});
  await settle();
  assert.deepEqual(playing(), []);
  assert.equal(combat.getFlag(MODULE_ID, "queues"), null);
  await combat.update({round: 1});
  await settle();
  assert.equal(playing().length, 1);
});

test("a fight that was running in 14.3 carries over", async () => {
  const combat = new Combat("c", [], {flags: {
    currentMusic: "fight", source: "settings", queueTrack: "fight.fight1",
    queues: {fight: {order: ["fight.fight1", "fight.fight0", "fight.fight2"], index: 0}}
  }});
  setupWorld([await ambience(), new Playlist("fight", {combat: true})], [combat], {pausedAmbienceSounds: ["amb.amb0"]});
  await track("amb0").update({pausedTime: 42});
  await track("fight1").update({playing: true});
  await enqueue(migrateWorld);
  await settle();
  assert.deepEqual(playing(), ["fight1"]);
  await track("fight1").end();
  assert.deepEqual(playing(), ["fight0"]);
  deleteCombat(combat);
  await settle();
  assert.deepEqual(playing(), ["amb0"]);
  assert.equal(track("amb0").position, 42);
});
