/**
 * Nik's Combat Music Maestro: previews in the config windows. They play on this client only.
 */

import { buildPass, findSound, isSimultaneous } from "./music.js";

let playing = [];
let request = 0;

export function stopPreview() {
  request++;
  for ( const sound of playing ) sound.stop({fade: 250});
  playing = [];
}

/** Play resolved music. A playlist or mix previews its first track, which is a random one when shuffling. */
export async function playPreview(data) {
  stopPreview();
  const current = request;
  const tracks = isSimultaneous(data) ? data.playlist.sounds.contents : [findSound(buildPass(data)[0])].filter(Boolean);
  await Promise.all(tracks.map(async track => {
    const sound = game.audio.create({src: track.path, context: track.context, singleton: false});
    await sound.load();
    if ( sound.failed || (current !== request) ) return; // Stopped or replaced while loading.
    playing.push(sound);
    await sound.play({volume: track.volume});
  }));
}
