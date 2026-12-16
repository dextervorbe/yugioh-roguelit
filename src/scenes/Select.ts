import * as Phaser from 'phaser';
import frameUrl from '../assets/ui/duelist-frame.png?url';
import blueFrameUrl from '../assets/ui/duelist-frame-blue.png?url';
import { CharacterDef } from '../core/defs';
import { G, newRun, route } from '../state';
import { setDescriptionSlots } from '../ui/descriptionOverlay';
import { button, heading, txt, W, H } from '../ui';

/** Where the live text and portrait sit, in each frame's own pixels. */
type FrameSpec = {
  key: string;
  url: string;
  srcW: number;
  srcH: number;
  window: { x: number; y: number; w: number; h: number };
  description: { x: number; y: number; w: number; h: number };
  name: { x: number; y: number };
  title: { x: number; y: number };
  statY: number;
  statX: number[];
  /** The portrait hole is transparent, so a backing shows through. */
  cutout: boolean;
  hover: number;
};

const FRAMES: Record<string, FrameSpec> = {
  yugi: {
    key: 'duelist-frame', url: frameUrl, srcW: 682, srcH: 1024,
    window: { x: 86, y: 96, w: 510, h: 442 },
    description: { x: 100, y: 708, w: 482, h: 128 },
    name: { x: 341, y: 52 }, title: { x: 341, y: 582 },
    statY: 661, statX: [189, 397, 596],
    cutout: true, hover: 0xfff6d2,
  },
  kiba: {
    key: 'duelist-frame-blue', url: blueFrameUrl, srcW: 545, srcH: 819,
    window: { x: 119, y: 123, w: 307, h: 304 },
    description: { x: 72, y: 574, w: 400, h: 108 },
    name: { x: 272, y: 61 }, title: { x: 272, y: 478 },
    statY: 532, statX: [152, 316, 474],
    cutout: false, hover: 0xe7f6ff,
  },
};
const frameFor = (id: string) => FRAMES[id] ?? FRAMES.yugi;
const SIGIL: Record<string, number> = { yugi: 0xc084fc, kiba: 0x7dd3fc };

/** Pick a duelist for the new run. Each card is the supplied frame filled with live stats. */
type CardView = {
  ch: CharacterDef;
  x: number; y: number; w: number; h: number;
  rect: { x: number; y: number; w: number; h: number };
  parts: { setAlpha(v: number): unknown }[];
  frame: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Graphics;
  pulse?: Phaser.Tweens.Tween;
};

export class Select extends Phaser.Scene {
  private cards: CardView[] = [];
  private hoveredId: string | null = null;
  constructor() { super('Select'); }

  preload() {
    for (const spec of Object.values(FRAMES)) {
      if (!this.textures.exists(spec.key)) this.load.image(spec.key, spec.url);
    }
  }

  create(data: { seed?: number }) {
    this.cameras.main.setBackgroundColor('#040125');

    for (const spec of Object.values(FRAMES)) this.textures.get(spec.key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    const frameH = 648;
    const gap = 18;
    const top = 64;
    // Every card uses Yugi's frame box. The other frames share that 2:3 shape.
    const frameW = frameH * (FRAMES.yugi.srcW / FRAMES.yugi.srcH);
    const widths = G.content.characters.slice(0, 2).map(() => frameW);
    const total = widths.reduce((n, w) => n + w, 0) + gap;
    const left = (W - total) / 2;
    this.drawBanner(left + widths[0] * 0.08, 8, total - widths[0] * 0.16, 46);

    this.cards = [];
    let x = left;
    G.content.characters.slice(0, 2).forEach((ch, i) => {
      this.drawCard(ch, x, top, widths[i], frameH, data?.seed);
      x += widths[i] + gap;
    });
    this.layoutDescriptions();
    // The camera is centered after create returns, so the first pass is short of the panels.
    this.events.once(Phaser.Scenes.Events.CREATE, this.layoutDescriptions);
    this.scale.on('resize', this.layoutDescriptions, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.layoutDescriptions, this);
      setDescriptionSlots([]);
    });

    button(this, 52, H - 36, 'Back', () => this.scene.start('Title'), 84, 40, 0x1a1030).setDepth(6);
  }

  /** Maps each frame's text panel into CSS pixels over the scaled canvas. */
  private layoutDescriptions = () => {
    const canvas = this.game.canvas.getBoundingClientRect();
    if (canvas.width < 2 || canvas.height < 2) return;
    const cam = this.cameras.main;
    const sx = canvas.width / this.scale.gameSize.width;
    const sy = canvas.height / this.scale.gameSize.height;
    setDescriptionSlots(this.cards.map(({ ch, rect }) => ({
      id: ch.id,
      description: ch.description,
      alpha: !this.hoveredId || ch.id === this.hoveredId ? 1 : 0.4,
      rect: {
        left: canvas.left + (rect.x - cam.scrollX) * sx,
        top: canvas.top + (rect.y - cam.scrollY) * sy,
        width: rect.w * sx,
        height: rect.h * sy,
      },
    })));
  };

  /** Covers the painted title and draws a live one. */
  private drawBanner(x: number, y: number, w: number, h: number) {
    const g = this.add.graphics().setDepth(5);
    g.fillStyle(0x140a28, 1);
    g.fillRoundedRect(x, y, w, h, 12);
    g.lineStyle(2, 0xe6c36a, 1);
    g.strokeRoundedRect(x, y, w, h, 12);
    heading(this, x + w / 2, y + h / 2, 'CHOOSE YOUR DUELIST', 24, '#f6f0e4', { strokeThickness: 2 }).setOrigin(0.5).setDepth(6);
  }

  private drawCard(ch: CharacterDef, x: number, y: number, w: number, h: number, seed?: number) {
    const spec = frameFor(ch.id);
    const sx = w / spec.srcW;
    const sy = h / spec.srcH;
    const at = (px: number, py: number) => ({ x: x + px * sx, y: y + py * sy });
    const win = {
      x: x + spec.window.x * sx,
      y: y + spec.window.y * sy,
      w: spec.window.w * sx,
      h: spec.window.h * sy,
    };
    const cx = win.x + win.w / 2;
    const sigil = SIGIL[ch.art] ?? 0xc4b5fd;

    const glow = this.add.graphics().setDepth(1);
    const well = this.add.graphics().setDepth(1);
    if (spec.cutout) {
      well.fillStyle(ch.art === 'kiba' ? 0x0c1c40 : 0x2a1048, 1);
      well.fillRect(win.x, win.y, win.w, win.h);
      const sy = win.y + win.h * 0.56;
      well.lineStyle(2, sigil, 0.8);
      well.strokeCircle(cx, sy, Math.min(win.w, win.h) * 0.34);
      well.lineStyle(1, sigil, 0.4);
      well.strokeCircle(cx, sy, Math.min(win.w, win.h) * 0.26);
      well.strokeCircle(cx, sy, Math.min(win.w, win.h) * 0.16);
    }

    const frame = this.add.image(x + w / 2, y + h / 2, spec.key).setDisplaySize(w, h).setDepth(2);

    const pkey = 'portrait_' + ch.art;
    let portrait: Phaser.GameObjects.Image | undefined;
    if (this.textures.exists(pkey)) {
      const img = this.textures.get(pkey).getSourceImage() as { width: number; height: number };
      const fit = Math.min((win.w * 0.94) / img.width, (win.h * 0.96) / img.height);
      portrait = this.add.image(cx, win.y + win.h - (spec.cutout ? 8 : 0), pkey).setOrigin(0.5, 1).setDisplaySize(img.width * fit, img.height * fit).setDepth(3);
    }

    const nameAt = at(spec.name.x, spec.name.y);
    const titleAt = at(spec.title.x, spec.title.y);
    const nameText = heading(this, nameAt.x, nameAt.y, ch.name.toUpperCase(), 22, '#f6f0e4', { strokeThickness: 2 }).setOrigin(0.5).setDepth(4);
    const titleText = txt(this, titleAt.x, titleAt.y, ch.title, 16, '#e6d3a1').setOrigin(0.5).setDepth(4);

    const energy = ch.energy ?? 3;
    const stats: Phaser.GameObjects.Text[] = [];
    const stat = (px: number, value: string) => {
      const p = at(px, spec.statY);
      const label = txt(this, p.x, p.y, value, 16, '#ffffff', { fontStyle: 'bold' }).setOrigin(0.5).setDepth(4);
      stats.push(label);
    };
    stat(spec.statX[0], String(ch.maxHp));
    stat(spec.statX[1], String(ch.starterDeck.length));
    stat(spec.statX[2], String(energy));

    this.cards.push({
      ch, x, y, w, h, frame, glow,
      parts: [well, frame, nameText, titleText, ...stats, ...(portrait ? [portrait] : [])],
      rect: {
        x: x + spec.description.x * sx,
        y: y + spec.description.y * sy,
        w: spec.description.w * sx,
        h: spec.description.h * sy,
      },
    });

    const zone = this.add.zone(x + w / 2, y + h / 2, w, h).setInteractive({ useHandCursor: true }).setDepth(5);
    zone.on('pointerover', () => this.applyHover(ch.id));
    zone.on('pointerout', () => { if (this.hoveredId === ch.id) this.applyHover(null); });
    zone.on('pointerup', () => { newRun(seed, ch.id); route(this); });
  }

  /** Bright rim on the card under the pointer, and a dim on the other duelist. */
  private applyHover(id: string | null) {
    this.hoveredId = id;
    for (const card of this.cards) {
      const hovered = id !== null && card.ch.id === id;
      const dimmed = id !== null && !hovered;
      card.parts.forEach((part) => part.setAlpha(dimmed ? 0.4 : 1));
      if (hovered) card.frame.setTint(frameFor(card.ch.id).hover);
      else card.frame.clearTint();
      card.pulse?.stop();
      card.pulse = undefined;
      card.glow.clear();
      card.glow.setAlpha(1);
      if (!hovered) continue;
      const { x, y, w, h } = card;
      card.glow.lineStyle(16, 0xffc94a, 0.35);
      card.glow.strokeRoundedRect(x - 10, y - 8, w + 20, h + 16, 30);
      card.glow.lineStyle(5, 0xfff3b0, 1);
      card.glow.strokeRoundedRect(x - 3, y - 3, w + 6, h + 6, 22);
      card.pulse = this.tweens.add({
        targets: card.glow, alpha: { from: 0.72, to: 1 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
      });
    }
    this.layoutDescriptions();
  }
}
