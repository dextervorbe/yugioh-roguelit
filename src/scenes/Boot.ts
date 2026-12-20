import * as Phaser from 'phaser';
import { createAnims, generateCreatureTextures, preloadStrips, trimSpriteSet } from '../render/art';
import { preloadFightBackgrounds } from '../render/backgrounds';
import { preloadCardArt } from '../render/cards';
import { txt, W, H } from '../ui';

export class Boot extends Phaser.Scene {
  constructor() { super('Boot'); }
  preload() {
    const t = txt(this, W / 2, H / 2, 'Loading…', 28).setOrigin(0.5);
    this.load.on('progress', (p: number) => t.setText(`Loading… ${Math.round(p * 100)}%`));
    preloadStrips(this);
    preloadCardArt(this);
    preloadFightBackgrounds(this);
  }
  create() {
    generateCreatureTextures(this);
    trimSpriteSet(this, 'yugi');
    trimSpriteSet(this, 'kiba', false);
    createAnims(this);
    this.scene.start('Title');
  }
}
