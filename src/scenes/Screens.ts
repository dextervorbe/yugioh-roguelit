import * as Phaser from 'phaser';
import { G, newRun, route } from '../state';
import { backdrop, button, CARD_H, CARD_W, cardReadout, cardView, heading, menuButton, PREVIEW_H, PREVIEW_W, txt, W, H } from '../ui';

function header(s: Phaser.Scene, title: string, sub = '') {
  backdrop(s);
  const r = G.run!.s;
  heading(s, W / 2, 60, title, 42, '#e9d5ff', { strokeThickness: 4 }).setOrigin(0.5);
  if (sub) txt(s, W / 2, 112, sub, 20, '#e4d8ff', { strokeThickness: 2 }).setOrigin(0.5);
  menuButton(s);
  txt(s, 20, 16, `♥ ${r.hp}/${r.maxHp}    ● ${r.gold} gold    Deck ${r.deck.length}`, 20, '#f5f0ff', { fontStyle: 'bold', strokeThickness: 3 });
}

function hoverable(s: Phaser.Scene, c: Phaser.GameObjects.Container, onClick: () => void) {
  c.setInteractive({ useHandCursor: true });
  const base = c.scale;
  c.on('pointerover', () => { s.tweens.killTweensOf(c); s.tweens.add({ targets: c, scale: base * 1.05, duration: 180, ease: 'Sine.easeOut' }); });
  c.on('pointerout', () => { s.tweens.killTweensOf(c); s.tweens.add({ targets: c, scale: base, duration: 180, ease: 'Sine.easeOut' }); });
  c.on('pointerup', onClick);
}

export class Reward extends Phaser.Scene {
  constructor() { super('Reward'); }
  create() {
    const run = G.run!; const r = run.s;
    header(this, 'Spoils', r.rewardGold ? `You found ${r.rewardGold} gold. Add one card to your deck:` : 'Add one card to your deck:');
    r.rewardChoices.forEach((id, i) => {
      const c = cardView(this, G.content, G.content.card(id), W / 2 + (i - 1) * 230, 340).setScale(1.25);
      hoverable(this, c, () => { run.chooseReward(i); route(this); });
    });
    button(this, W / 2, 590, 'Skip', () => { run.chooseReward(-1); route(this); }, 180, 50, 0x3f3f46);
  }
}

export class Rest extends Phaser.Scene {
  constructor() { super('Rest'); }
  create() {
    const run = G.run!;
    header(this, 'Campfire', 'Rest to recover, or meditate to remove a card.');
    const fire = this.add.image(W / 2, 360, 'cr_wisp').setTint(0xff9a3c).setScale(1.6);
    this.tweens.add({ targets: fire, scaleY: 1.75, yoyo: true, repeat: -1, duration: 450 });
    button(this, W / 2 - 170, 540, `Rest (+${Math.ceil(run.s.maxHp * 0.3)} HP)`, () => { run.rest(); route(this); }, 280, 60, 0x15803d);
    button(this, W / 2 + 170, 540, 'Remove a card', () => this.scene.launch('Deck', { mode: 'purge' }), 280, 60, 0x7c2d12);
  }
}

export class Shop extends Phaser.Scene {
  constructor() { super('Shop'); }
  create() {
    const run = G.run!;
    header(this, 'Wandering Merchant', 'Click a card to buy it.');
    run.s.shop.forEach((it, i) => {
      const x = W / 2 + (i - 2) * 190, y = 320;
      const c = cardView(this, G.content, G.content.card(it.cardId), x, y);
      const price = txt(this, x, y + CARD_H / 2 + 22, it.sold ? 'SOLD' : `● ${it.price}`, 22, it.sold ? '#71717a' : run.s.gold >= it.price ? '#fde68a' : '#f87171').setOrigin(0.5);
      if (it.sold) c.setAlpha(0.35);
      else hoverable(this, c, () => { if (run.buy(i)) this.scene.restart(); else this.cameras.main.shake(100, 0.004); });
      void price;
    });
    const rm = button(this, W / 2 - 160, 620, `Remove a card (● ${run.s.removePrice})`, () => this.scene.launch('Deck', { mode: 'shopRemove' }), 300, 54, 0x7c2d12);
    rm.setEnabled(run.s.gold >= run.s.removePrice);
    button(this, W / 2 + 160, 620, 'Leave', () => { run.leaveShop(); route(this); }, 200, 54, 0x3f3f46);
  }
}

export class EventScene extends Phaser.Scene {
  constructor() { super('Event'); }
  create() {
    const run = G.run!;
    header(this, 'Strange Encounter');
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.5).fillRoundedRect(W / 2 - 360, 200, 720, 220, 18).lineStyle(2, 0x8b5cf6, 0.8).strokeRoundedRect(W / 2 - 360, 200, 720, 220, 18);
    txt(this, W / 2, 310, run.s.eventText, 24, '#f1ecff', { wordWrap: { width: 640 }, align: 'center' }).setOrigin(0.5);
    button(this, W / 2, 520, 'Continue', () => { run.leaveEvent(); route(this); }, 220, 56);
  }
}

/** Modal deck list. Modes: view, purge (rest site), shopRemove. */
export class Deck extends Phaser.Scene {
  private preview: Phaser.GameObjects.Container | null = null;
  private previewCard: Phaser.GameObjects.Container | null = null;
  private previewShow?: Phaser.Time.TimerEvent;
  private previewHide?: Phaser.Time.TimerEvent;

  constructor() { super('Deck'); }

  create(data: { mode: 'view' | 'purge' | 'shopRemove' }) {
    const run = G.run!;
    this.add.rectangle(W / 2, H / 2, 8000, 8000, 0x000000, 0.85).setInteractive();
    const title = data.mode === 'view' ? `Your deck (${run.s.deck.length})` : 'Choose a card to remove';
    heading(this, W / 2, 34, title, 30, '#f5f0ff', { strokeThickness: 3 }).setOrigin(0.5);
    const sorted = run.s.deck.map((id, i) => ({ id, i })).sort((a, b) => a.id.localeCompare(b.id));
    const perRow = 8, sc = 0.72, gapX = CARD_W * sc + 10, gapY = CARD_H * sc + 12;
    const container = this.add.container(0, 0);
    sorted.forEach(({ id, i }, k) => {
      const x = W / 2 + ((k % perRow) - (perRow - 1) / 2) * gapX;
      const y = 90 + CARD_H * sc / 2 + Math.floor(k / perRow) * gapY;
      const c = cardView(this, G.content, G.content.card(id), x, y).setScale(sc);
      container.add(c);
      c.setInteractive({ useHandCursor: true });
      c.on('pointerover', () => {
        this.tweens.killTweensOf(c);
        this.tweens.add({ targets: c, scale: sc * 1.04, duration: 140, ease: 'Sine.easeOut' });
        this.armPreview(c, id);
      });
      c.on('pointerout', () => {
        this.tweens.killTweensOf(c);
        this.tweens.add({ targets: c, scale: sc, duration: 140, ease: 'Sine.easeOut' });
        this.schedulePreviewHide();
      });
      if (data.mode !== 'view') c.on('pointerup', () => {
        this.hidePreview();
        if (data.mode === 'purge') run.purge(i); else run.shopRemove(i);
        this.scene.stop();
        route(this.scene.get(data.mode === 'purge' ? 'Rest' : 'Shop'));
      });
    });
    const maxScroll = Math.max(0, 90 + Math.ceil(sorted.length / perRow) * gapY - (H - 90));
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      this.hidePreview();
      container.y = Phaser.Math.Clamp(container.y - dy, -maxScroll, 0);
    });
    button(this, W - 100, 34, 'Close', () => { this.hidePreview(); this.scene.stop(); }, 150, 44, 0x3f3f46);
    this.events.once('shutdown', () => this.hidePreview());
  }

  /** Large reading copy, same card as the fight hover. The deck grid stays put. */
  private armPreview(card: Phaser.GameObjects.Container, id: string) {
    this.previewHide?.remove(false);
    this.previewHide = undefined;
    if (this.preview && this.previewCard === card) {
      this.previewShow?.remove(false);
      this.previewShow = undefined;
      return;
    }
    this.previewShow?.remove(false);
    this.previewShow = this.time.delayedCall(180, () => this.showPreview(card, id));
  }

  private showPreview(card: Phaser.GameObjects.Container, id: string) {
    if (!card.active) return;
    if (this.previewCard === card && this.preview) return;
    this.hidePreview();
    const face = cardReadout(this, G.content, G.content.card(id), W / 2, H / 2).setAlpha(0).setScale(0.96);
    this.tweens.add({ targets: face, alpha: 1, scale: 1, duration: 140, ease: 'Sine.easeOut' });
    face.setInteractive(new Phaser.Geom.Rectangle(-PREVIEW_W / 2, -PREVIEW_H / 2, PREVIEW_W, PREVIEW_H), Phaser.Geom.Rectangle.Contains);
    face.on('pointerover', () => { this.previewHide?.remove(false); this.previewHide = undefined; });
    face.on('pointerout', () => this.schedulePreviewHide());
    this.preview = face;
    this.previewCard = card;
  }

  private schedulePreviewHide() {
    this.previewShow?.remove(false);
    this.previewShow = undefined;
    if (!this.preview) return;
    this.previewHide?.remove(false);
    this.previewHide = this.time.delayedCall(420, () => this.hidePreview());
  }

  private hidePreview() {
    this.previewShow?.remove(false);
    this.previewHide?.remove(false);
    this.previewShow = undefined;
    this.previewHide = undefined;
    this.preview?.destroy();
    this.preview = null;
    this.previewCard = null;
  }
}

export class GameOver extends Phaser.Scene {
  constructor() { super('GameOver'); }
  create() {
    const r = G.run!.s; const won = r.phase === 'victory';
    backdrop(this, won ? 0x1d3b2a : 0x3b1d1d);
    heading(this, W / 2, 200, won ? 'The Storm Tyrant falls.' : 'Your run ends here.', 46, won ? '#86efac' : '#fca5a5', { strokeThickness: 4 }).setOrigin(0.5);
    const row = r.current >= 0 ? r.map.nodes[r.current].row + 1 : 0;
    txt(this, W / 2, 300, `Floor reached ${row}    Battles won ${r.combatsWon}    Deck ${r.deck.length} cards    Seed ${r.seed}`, 22, '#e2e8f0').setOrigin(0.5);
    button(this, W / 2 - 130, 420, 'New Run', () => this.scene.start('Select', {}), 220, 60);
    button(this, W / 2 + 130, 420, 'Same Seed', () => { newRun(r.seed); route(this); }, 220, 60, 0x4338ca);
    button(this, W / 2, 500, 'Title screen', () => this.scene.start('Title'), 220, 50, 0x3f3f46);
  }
}
