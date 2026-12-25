/**
 * Nik's Combat Music Maestro: export and import of combat playlists.
 * The file format matches Combat Music Master's, so its exports can be imported here.
 */

import { MODULE_ID, debugLog, t, tf } from "./constants.js";
import { getCombatMusicList } from "./music.js";
import { getSetting, setSetting } from "./settings.js";
import { exportTraitRules, importTraitRules } from "./traits.js";

export function exportMusicConfig() {
  const defaultPlaylist = getSetting("defaultPlaylist");
  const data = {
    world: game.world.id,
    version: game.modules.get(MODULE_ID)?.version ?? "?",
    exportedAt: new Date().toISOString(),
    combatPlaylistMode: getSetting("combatPlaylistMode"),
    playlists: getCombatMusicList().map(playlist => ({
      name: playlist.name,
      default: playlist.id === defaultPlaylist,
      mode: playlist.getFlag(MODULE_ID, "originalMode") ?? playlist.mode,
      fade: playlist.fade,
      channel: playlist.channel,
      sounds: playlist.sounds.contents.map(sound => ({
        name: sound.name,
        path: sound.path,
        volume: sound.volume,
        repeat: sound.repeat,
        streaming: sound.streaming,
        fade: sound.fade,
        channel: sound.channel
      }))
    }))
  };
  const traitRules = exportTraitRules();
  if ( traitRules ) data.traitRules = traitRules;
  foundry.utils.saveDataToFile(JSON.stringify(data, null, 2), "application/json", `${game.world.id}.music.json`);
  ui.notifications.info("NCMM.Transfer.Exported", {localize: true});
}

/** Ask for a file and import it. Resolves to true if something was imported. */
export function importMusicConfig() {
  return new Promise(resolve => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.addEventListener("cancel", () => resolve(false));
    input.addEventListener("change", async () => {
      const file = input.files[0];
      if ( !file ) return resolve(false);
      resolve(await importFile(file));
    });
    input.click();
  });
}

async function importFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    ui.notifications.error("NCMM.Transfer.InvalidJson", {localize: true});
    return false;
  }
  if ( !Array.isArray(data?.playlists) ) {
    ui.notifications.error("NCMM.Transfer.InvalidFile", {localize: true});
    return false;
  }
  if ( !(await confirmOverwrite(data)) ) return false;
  try {
    await applyImport(data);
  } catch (error) {
    console.error(`${MODULE_ID} |`, error);
    ui.notifications.error("NCMM.Transfer.Failed", {localize: true});
    return false;
  }
  ui.notifications.info("NCMM.Transfer.Imported", {localize: true});
  return true;
}

/** Ask before an import changes playlists or trait rules that exist already. */
async function confirmOverwrite(data) {
  const names = new Set(data.playlists.map(entry => entry?.name).filter(name => name && game.playlists.getName(name)));
  const replacesRules = Array.isArray(data.traitRules) && !!exportTraitRules()?.length;
  if ( !names.size && !replacesRules ) return true;
  const lines = [];
  if ( names.size ) lines.push(tf("Transfer.ConfirmPlaylists", {names: [...names].join(", ")}));
  if ( replacesRules ) lines.push(t("Transfer.ConfirmRules"));
  return !!(await foundry.applications.api.DialogV2.confirm({
    window: {title: "NCMM.Transfer.ConfirmTitle"},
    content: lines.map(line => `<p>${foundry.utils.escapeHTML(line)}</p>`).join("")
  }));
}

/** Only the given properties an export contains. Older exports have fewer. */
const present = (entry, keys) => Object.fromEntries(keys.filter(key => entry[key] !== undefined).map(k => [k, entry[k]]));

async function applyImport(data) {
  const Playlist = foundry.documents.Playlist;
  const playlists = new Map();
  let defaultId = "";

  for ( const entry of data.playlists ) {
    if ( !entry?.name ) continue;
    let playlist = game.playlists.getName(entry.name);
    const mode = entry.mode ?? playlist?.mode ?? CONST.PLAYLIST_MODES.SEQUENTIAL;
    if ( playlist ) await playlist.update({mode});
    else playlist = await Playlist.create({name: entry.name, mode, ...present(entry, ["fade", "channel"])});
    await playlist.setFlag(MODULE_ID, "combat", true);
    if ( entry.default ) defaultId = playlist.id;
    playlists.set(entry.name, playlist);

    const create = [];
    const update = [];
    for ( const sound of entry.sounds ?? [] ) {
      if ( !sound?.name || !sound.path ) continue;
      const existing = playlist.sounds.getName(sound.name);
      if ( existing ) update.push({_id: existing.id, path: sound.path});
      else {
        create.push({
          name: sound.name,
          path: sound.path,
          volume: sound.volume ?? 0.8,
          repeat: sound.repeat ?? false,
          streaming: sound.streaming ?? false,
          ...present(sound, ["fade", "channel"])
        });
      }
    }
    if ( update.length ) await playlist.updateEmbeddedDocuments("PlaylistSound", update);
    if ( create.length ) await playlist.createEmbeddedDocuments("PlaylistSound", create);
  }

  if ( defaultId ) await setSetting("defaultPlaylist", defaultId);
  if ( ["pick", "combine"].includes(data.combatPlaylistMode) ) {
    await setSetting("combatPlaylistMode", data.combatPlaylistMode);
  }
  await importTraitRules(data.traitRules, playlists);
  debugLog("Import complete", {playlists: playlists.size, defaultId});
}
