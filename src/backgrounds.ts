import * as Phaser from 'phaser';
import { H, W } from './ui';

const GROUND = 455;

const SCENES = [
  { id: 'forest', foot: 1, ground: GROUND + 78 },
  // The ruins painting ends in a cliff. Plant the feet on the stone platform above it.
  { id: 'ruins', foot: 0.68, ground: GROUND },
  { id: 'moon', foot: 1, ground: GROUND + 78 },
] as const;

const jpg = import.meta.glob('./assets/backgrounds/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const png = import.meta.glob('./assets/backgrounds/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const webp = import.meta.glob('./assets/backgrounds/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const files: Record<string, string> = { ...jpg, ...png, ...webp };

export const fightBackgroundKey = (id: string) => 'bg_' + id;

export function preloadFightBackgrounds(scene: Phaser.Scene) {
  for (const [path, url] of Object.entries(files)) {
    const id = path.split('/').pop()!.replace(/\.(jpg|png|webp)$/, '');
    scene.load.image(fightBackgroundKey(id), url);
  }
}

/** Stable for one map node, and different nodes land on different paintings. */
export function fightSceneFor(seed: number, nodeIndex: number) {
  const i = Math.abs(((seed >>> 0) + Math.max(0, nodeIndex) * 97) % SCENES.length);
  return SCENES[i];
}

/**
 * Cover the battlefield with one painting. The foreground stays at the
 * characters' feet; the hand sits on a dark fade over the bottom of the scene.
 */
export function placeFightBackground(scene: Phaser.Scene, id: string) {
  const sceneArt = SCENES.find((s) => s.id === id) ?? SCENES[0];
  const key = fightBackgroundKey(sceneArt.id);
  const src = scene.textures.get(key).getSourceImage() as { width: number; height: number };
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
  const img = scene.add.image(W / 2, sceneArt.ground, key).setOrigin(0.5, sceneArt.foot).setDepth(-20);
  // The paintings are brighter than the fighters. Pull the standing ground back so pale sprites read.
  const stage = scene.add.graphics().setDepth(-14);
  const shade = scene.add.graphics().setDepth(-8);
  const layout = () => {
    const gw = scene.scale.gameSize.width;
    const gh = scene.scale.gameSize.height;
    const scrollX = (W - gw) / 2;
    const scrollY = (H - gh) / 2;
    const above = sceneArt.ground - scrollY;
    const scale = Math.max(gw / src.width, above / (sceneArt.foot * src.height));
    img.setPosition(W / 2, sceneArt.ground).setScale(scale);
    const bandTop = GROUND - 280;
    stage.clear();
    stage.fillGradientStyle(0x0c0618, 0x0c0618, 0x0c0618, 0x0c0618, 0, 0, 0.42, 0.42);
    stage.fillRect(scrollX, bandTop, gw, Math.max(0, scrollY + gh - bandTop));
    const fadeTop = GROUND + 36;
    shade.clear();
    shade.fillGradientStyle(0x07060f, 0x07060f, 0x07060f, 0x07060f, 0.05, 0.05, 0.78, 0.78);
    shade.fillRect(scrollX, fadeTop, gw, Math.max(0, scrollY + gh - fadeTop));
  };
  layout();
  scene.scale.on('resize', layout);
  scene.events.once('shutdown', () => scene.scale.off('resize', layout));
}
