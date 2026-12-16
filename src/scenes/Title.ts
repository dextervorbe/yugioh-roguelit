import * as Phaser from 'phaser';
import { Combat } from '../core/combat';
import { Rng } from '../core/rng';
import { Run } from '../core/run';
import { G, hasSave, loadSave, route } from '../state';
import { backdrop, W, H } from '../ui';

/** The title painting covers the window. Fight scenes do not use this image. */
function placeHomeBackground(scene: Phaser.Scene) {
  const key = 'bg_home';
  if (!scene.textures.exists(key)) { backdrop(scene); return; }
  const texture = scene.textures.get(key);
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
  const src = texture.getSourceImage() as { width: number; height: number };
  const img = scene.add.image(W / 2, H / 2, key).setDepth(-20);
  const layout = () => {
    const gw = scene.scale.gameSize.width;
    const gh = scene.scale.gameSize.height;
    img.setPosition(W / 2, H / 2).setScale(Math.max(gw / src.width, gh / src.height));
  };
  layout();
  scene.scale.on('resize', layout);
  scene.events.once('shutdown', () => scene.scale.off('resize', layout));
}

export class Title extends Phaser.Scene {
  constructor() { super('Title'); }
  create() {
    placeHomeBackground(this);
    const root = document.getElementById('title-screen');
    const newRun = document.getElementById('new-run');
    const cont = document.getElementById('continue') as HTMLButtonElement | null;
    const duel = document.getElementById('duel-yugi');
    if (!root || !newRun || !cont || !duel) return;
    const seedParam = new URLSearchParams(location.search).get('seed');
    const onNew = () => this.scene.start('Select', { seed: seedParam ? Number(seedParam) >>> 0 : undefined });
    const onCont = () => { if (loadSave()) route(this); };
    const onDuel = () => this.startDuel();
    cont.disabled = !hasSave();
    root.classList.add('is-open');
    newRun.addEventListener('click', onNew);
    cont.addEventListener('click', onCont);
    duel.addEventListener('click', onDuel);
    this.events.once('shutdown', () => {
      root.classList.remove('is-open');
      newRun.removeEventListener('click', onNew);
      cont.removeEventListener('click', onCont);
      duel.removeEventListener('click', onDuel);
    });
  }

  /** Kaiba's starter deck against AI Yugi and his Dark Magician deck. The saved run is left alone. */
  private startDuel() {
    const seed = (Math.floor(Math.random() * 0xffffffff) >>> 0);
    const run = Run.create(G.content, seed, 'kiba');
    const yugi = G.content.character('yugi');
    run.exhibition = true;
    run.s.phase = 'combat';
    run.combat = Combat.startDuel(G.content, run.s.deck, run.s.hp, run.s.maxHp, G.content.character('kiba').energy ?? 3, {
      name: yugi.name, art: yugi.art, hp: yugi.maxHp, energy: yugi.energy ?? 4, deck: [...yugi.starterDeck],
    }, Rng.derive(seed, 11));
    G.run = run;
    this.scene.start('Combat');
  }
}
