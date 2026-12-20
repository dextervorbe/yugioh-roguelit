import * as Phaser from 'phaser';

/** Painted card illustrations, keyed by card id. */
export const cardArts = import.meta.glob('../assets/cards/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** Painted illustration for one card, or undefined when that card has none. */
export function cardArtUrl(id: string) {
  return cardArts[`../assets/cards/${id}.jpg`];
}

export const cardArtKey = (id: string) => 'cardart_' + id;

export function preloadCardArt(scene: Phaser.Scene) {
  for (const [path, url] of Object.entries(cardArts)) {
    const id = path.split('/').pop()!.replace(/\.jpg$/, '');
    scene.load.image(cardArtKey(id), url);
  }
}
