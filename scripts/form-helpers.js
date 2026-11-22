/**
 * Nik's Combat Music Maestro: playlist and track dropdowns shared by the config windows.
 */

import { getSelectablePlaylists } from "./music.js";

/** Selectable playlists, plus the current one if it's no longer selectable, so saving can't silently drop it. */
export function playlistChoices(selectedId) {
  const playlists = [...getSelectablePlaylists()];
  const selected = game.playlists.get(selectedId);
  if ( selected && !playlists.includes(selected) ) playlists.push(selected);
  return playlists.map(p => ({value: p.id, label: p.name}));
}

export function trackChoices(playlistId) {
  return game.playlists.get(playlistId)?.sounds.contents.map(s => ({value: s.id, label: s.name})) ?? [];
}

/** Replace a track dropdown's options after its playlist changed. */
export function fillTrackSelect(select, playlistId) {
  if ( !select ) return;
  const option = (value, label) => {
    const element = document.createElement("option");
    element.value = value;
    element.textContent = label;
    return element;
  };
  select.replaceChildren(option("", ""), ...trackChoices(playlistId).map(c => option(c.value, c.label)));
}
