import * as Phaser from 'phaser';
import { G, clearSave, save } from '../state';
import { button, heading, txt, W, H } from '../ui';

const GAME_SCENES = ['Map', 'Combat', 'Reward', 'Rest', 'Shop', 'Event', 'Deck'];

/** Pause menu over any run screen: resume, save and return to title, or abandon the run. */
export class Menu extends Phaser.Scene {
  constructor() { super('Menu'); }
  create(data: { from: string }) {
    const inCombat = G.run?.s.phase === 'combat';
    const exhibition = !!G.run?.exhibition;
    this.scene.pause(data.from);
    this.add.rectangle(W / 2, H / 2, 8000, 8000, 0x000000, 0.75).setInteractive();
    const g = this.add.graphics();
    g.fillStyle(0x1b1733, 1).fillRoundedRect(W / 2 - 300, H / 2 - 220, 600, 440, 20).lineStyle(2, 0x8b5cf6, 0.9).strokeRoundedRect(W / 2 - 300, H / 2 - 220, 600, 440, 20);
    heading(this, W / 2, H / 2 - 175, 'Paused', 40, '#f5f0ff', { strokeThickness: 4 }).setOrigin(0.5);
    txt(this, W / 2, H / 2 - 120, exhibition
      ? 'This duel is not part of your saved run.\nReturning to the title leaves that run as it was.'
      : inCombat
      ? 'Leaving now saves your run from just before this fight.\nContinue later to choose your path again.'
      : 'Your run is saved. Use Continue on the title screen\nto pick up where you left off.', 17, '#c4b5fd', { align: 'center' }).setOrigin(0.5);

    const back = () => { GAME_SCENES.forEach((k) => this.scene.stop(k)); this.scene.start('Title'); };
    let confirmStep = false;
    button(this, W / 2, H / 2 - 30, 'Resume', () => { this.scene.resume(data.from); this.scene.stop(); }, 320, 56);
    if (exhibition) {
      button(this, W / 2, H / 2 + 45, 'Return to title', () => back(), 320, 56, 0x4338ca);
    } else {
      button(this, W / 2, H / 2 + 45, 'Save & return to title', () => { save(); back(); }, 320, 56, 0x4338ca);
      const abandon = button(this, W / 2, H / 2 + 120, 'Abandon run', () => {
        if (!confirmStep) { confirmStep = true; abandon.setLabel('Click again to abandon'); return; }
        clearSave(); back();
      }, 320, 56, 0x9f1239);
      txt(this, W / 2, H / 2 + 180, 'Abandoning deletes this run for good.', 14, '#fca5a5').setOrigin(0.5);
    }
    this.input.keyboard?.once('keydown-ESC', () => { this.scene.resume(data.from); this.scene.stop(); });
  }
}
