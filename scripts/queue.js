/**
 * Nik's Combat Music Maestro: the order in which tracks play. Pure functions, no documents.
 *
 * A queue is `{order: string[], index: number, time: number|null}`. `order` holds track references, `time` is where the
 * current track was paused.
 */

export const pick = array => array[Math.floor(Math.random() * array.length)];

export function shuffled(array) {
  const result = [...array];
  for ( let i = result.length - 1; i > 0; i-- ) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** A shuffled pass. `avoid` won't come first, so no track plays twice in a row. */
export function shuffledPass(references, avoid) {
  const order = shuffled(references);
  if ( (order.length > 1) && (order[0] === avoid) ) [order[0], order[1]] = [order[1], order[0]];
  return order;
}

/**
 * Start a queue.
 * @param {(avoid?: string) => string[]} buildPass  Returns one full pass over the tracks.
 * @param {string} [first]                          A track to start with.
 */
export function createQueue(buildPass, first) {
  const order = first ? [first, ...buildPass(first).filter(r => r !== first)] : buildPass();
  return order.length ? extendQueue({order, index: 0, time: null}, buildPass) : null;
}

/** Keep a following track in the queue, so every client can preload it. New tracks join here. */
export function extendQueue(queue, buildPass) {
  if ( queue.index < queue.order.length - 1 ) return queue;
  const last = queue.order[queue.index];
  return {order: [last, ...buildPass(last)], index: 0, time: queue.time ?? null};
}

/**
 * Move to the next playable track. Deleted tracks are skipped.
 * @returns {object|null}  The new queue, or null if nothing in it can play.
 */
export function advanceQueue(queue, buildPass, exists, direction = 1) {
  const {order, index: start} = extendQueue(queue, buildPass);
  let index = start;
  for ( let n = 0; n < order.length; n++ ) {
    index = (index + direction + order.length) % order.length;
    if ( exists(order[index]) ) return extendQueue({order, index, time: null}, buildPass);
  }
  return null;
}

export const currentTrack = queue => queue?.order[queue.index] ?? "";
export const followingTrack = queue => queue?.order[queue.index + 1] ?? "";
