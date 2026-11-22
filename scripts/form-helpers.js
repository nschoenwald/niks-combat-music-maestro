/**
 * Nik's Combat Music Maestro: the playlist and track pickers shared by the config windows.
 *
 * A picker is an element (class `ncmm-picker`) holding `<multi-select data-field="playlist">` and
 * `<select data-field="track">`. A track can only be chosen when exactly one playlist is selected.
 */

import { tf } from "./constants.js";
import { combineMusic, getSelectablePlaylists, parseMusic, stringifyMusic } from "./music.js";

/** Selectable playlists, plus the current ones if they're no longer selectable, so saving can't drop them. */
export function playlistChoices(selectedIds = []) {
  const playlists = [...getSelectablePlaylists()];
  for ( const id of selectedIds ) {
    const selected = game.playlists.get(id);
    if ( selected && !playlists.includes(selected) ) playlists.push(selected);
  }
  return playlists.map(p => ({value: p.id, label: p.name}));
}

export function trackChoices(playlistIds = []) {
  if ( playlistIds.length !== 1 ) return [];
  return game.playlists.get(playlistIds[0])?.sounds.contents.map(s => ({value: s.id, label: s.name})) ?? [];
}

/** The picker's values for a stored music reference. */
export function pickerState(music) {
  const {data} = parseMusic(music);
  const playlistIds = data?.playlists.map(p => p.id) ?? [];
  return {playlistIds, trackId: data?.track?.id ?? ""};
}

const selectedIds = picker => [...(picker.querySelector("[data-field=playlist]")?.value ?? [])]
  .filter(id => game.playlists.has(id));

/** The music reference a picker currently describes. */
export function readPicker(picker) {
  const ids = selectedIds(picker);
  if ( ids.length !== 1 ) return combineMusic(ids);
  const playlist = game.playlists.get(ids[0]);
  const track = playlist.sounds.get(picker.querySelector("[data-field=track]").value);
  return stringifyMusic(track ?? playlist);
}

function syncTrackSelect(picker) {
  const select = picker.querySelector("[data-field=track]");
  const ids = selectedIds(picker);
  const value = select.value;
  const option = (optionValue, label) => {
    const element = document.createElement("option");
    element.value = optionValue;
    element.textContent = label;
    return element;
  };
  const choices = trackChoices(ids);
  select.replaceChildren(option("", ""), ...choices.map(c => option(c.value, c.label)));
  select.value = choices.some(c => c.value === value) ? value : "";
  select.disabled = ids.length !== 1;
}

/** All tracks set to Repeat in these playlists. They'd loop forever instead of handing over to the next track. */
function repeatingTracks(playlistIds) {
  return playlistIds.flatMap(id => game.playlists.get(id)?.sounds.filter(s => s.repeat) ?? []);
}

async function turnOffRepeat(playlistIds) {
  for ( const id of playlistIds ) {
    const playlist = game.playlists.get(id);
    const updates = playlist?.sounds.filter(s => s.repeat).map(s => ({_id: s.id, repeat: false})) ?? [];
    if ( updates.length ) await playlist.updateEmbeddedDocuments("PlaylistSound", updates);
  }
}

/**
 * Connect the Repeat warning of a window.
 * @param {HTMLElement} root            The window's content.
 * @param {() => string[]} getMixIds    The ids of all playlists that are part of a mix.
 * @returns {() => void}                Call to update the warning.
 */
export function bindRepeatWarning(root, getMixIds) {
  const box = root.querySelector(".ncmm-repeat-warning");
  if ( !box ) return () => {};
  const refresh = () => {
    const count = repeatingTracks(getMixIds()).length;
    box.hidden = !count;
    if ( count ) box.querySelector("span").textContent = tf("Repeat.Warning", {count});
  };
  box.querySelector("button").addEventListener("click", async () => {
    await turnOffRepeat(getMixIds());
    refresh();
  });
  refresh();
  return refresh;
}

/** Connect every picker in a window, and its Repeat warning. */
export function bindPickers(root) {
  const pickers = [...root.querySelectorAll(".ncmm-picker")];
  const getMixIds = () => [...new Set(pickers.flatMap(picker => {
    const ids = selectedIds(picker);
    return ids.length > 1 ? ids : [];
  }))];
  const refresh = bindRepeatWarning(root, getMixIds);
  for ( const picker of pickers ) {
    picker.querySelector("[data-field=track]").disabled = selectedIds(picker).length !== 1;
    picker.querySelector("[data-field=playlist]").addEventListener("change", () => {
      syncTrackSelect(picker);
      refresh();
    });
  }
}
