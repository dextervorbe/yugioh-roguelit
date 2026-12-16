import * as Phaser from 'phaser';
import { NodeType } from '../core/map';
import { G, route } from '../state';
import { backdrop, button, COLORS, menuButton, txt, W } from '../ui';

const NODE_STYLE: Record<NodeType, { color: number; glyph: string; label: string }> = {
  duel: { color: 0xb45309, glyph: '⚔', label: 'Duel' },
  elite: { color: 0xb91c1c, glyph: '☠', label: 'Elite' },
  event: { color: 0x0e7490, glyph: '?', label: 'Event' },
  shop: { color: 0xa16207, glyph: '$', label: 'Shop' },
  rest: { color: 0x15803d, glyph: '♨', label: 'Rest' },
  treasure: { color: 0xca8a04, glyph: '✦', label: 'Treasure' },
  boss: { color: 0x7e22ce, glyph: '♛', label: 'Boss' },
};

const ROW_H = 105, TOP = 120;

export class MapScene extends Phaser.Scene {
  constructor() { super('Map'); }

  create() {
    const run = G.run!; const m = run.s.map;
    backdrop(this);
    const worldH = TOP + (m.rows + 1) * ROW_H + 80;
    const viewH = () => this.scale.gameSize.height;
    this.cameras.main.setBounds(0, 0, W, worldH);
    const rnd = new Phaser.Math.RandomDataGenerator([String(run.s.seed)]);
    const pos = m.nodes.map((n) => ({
      x: n.type === 'boss' ? W / 2 : 300 + n.col * 113 + rnd.between(-18, 18),
      y: worldH - 90 - n.row * ROW_H + (n.type === 'boss' ? -20 : rnd.between(-14, 14)),
    }));

    // path history: walk back the visited chain is not stored, so highlight only the current node
    const g = this.add.graphics();
    m.nodes.forEach((n, i) => n.next.forEach((j) => {
      g.lineStyle(3, 0x6d5fa8, 0.55);
      const a = pos[i], b = pos[j];
      const steps = 8;
      for (let k = 0; k < steps; k += 2) {
        const p0 = { x: a.x + (b.x - a.x) * k / steps, y: a.y + (b.y - a.y) * k / steps };
        const p1 = { x: a.x + (b.x - a.x) * (k + 1) / steps, y: a.y + (b.y - a.y) * (k + 1) / steps };
        g.lineBetween(p0.x, p0.y, p1.x, p1.y);
      }
    }));

    const reachable = new Set(run.reachable());
    m.nodes.forEach((n, i) => {
      const st = NODE_STYLE[n.type];
      const r = n.type === 'boss' ? 46 : 26;
      const c = this.add.container(pos[i].x, pos[i].y);
      const cg = this.add.graphics();
      const passed = run.s.current >= 0 && n.row <= m.nodes[run.s.current].row && i !== run.s.current;
      cg.fillStyle(st.color, passed ? 0.35 : 1).fillCircle(0, 0, r).lineStyle(3, 0xffffff, reachable.has(i) ? 1 : 0.25).strokeCircle(0, 0, r);
      c.add([cg, txt(this, 0, 1, st.glyph, n.type === 'boss' ? 40 : 24, '#ffffff').setOrigin(0.5).setAlpha(passed ? 0.5 : 1)]);
      if (i === run.s.current) {
        const ring = this.add.circle(0, 0, r + 9).setStrokeStyle(4, COLORS.gold);
        c.addAt(ring, 0);
      }
      if (reachable.has(i)) {
        this.tweens.add({ targets: c, scale: 1.08, yoyo: true, repeat: -1, duration: 980, ease: 'Sine.easeInOut' });
        c.setSize(r * 2 + 10, r * 2 + 10).setInteractive({ useHandCursor: true });
        c.on('pointerup', () => { if (run.enter(i)) route(this); });
      }
    });

    // camera: start at the current row, scroll with wheel / drag
    const focusRow = run.s.current >= 0 ? m.nodes[run.s.current].row : 0;
    this.cameras.main.scrollY = Phaser.Math.Clamp(worldH - 90 - focusRow * ROW_H - viewH() * 0.7, 0, Math.max(0, worldH - viewH()));
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => { this.cameras.main.scrollY = Phaser.Math.Clamp(this.cameras.main.scrollY + dy, 0, Math.max(0, worldH - viewH())); });
    let dragY: number | null = null;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => { dragY = p.y; });
    this.input.on('pointerup', () => { dragY = null; });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (dragY === null || !p.isDown) return;
      this.cameras.main.scrollY = Phaser.Math.Clamp(this.cameras.main.scrollY - (p.y - dragY), 0, Math.max(0, worldH - viewH())); dragY = p.y;
    });

    this.hud();
  }

  private hud() {
    const s = G.run!.s;
    const bar = this.add.graphics().setScrollFactor(1, 0).setDepth(10);
    const add = <T extends Phaser.GameObjects.GameObject & { setScrollFactor(x: number, y?: number): T; setDepth(v: number): T }>(o: T) => o.setScrollFactor(1, 0).setDepth(11);
    bar.fillStyle(0x000000, 0.65).fillRect(-2000, 0, 6000, 56);
    add(txt(this, 20, 14, `♥ ${s.hp}/${s.maxHp}`, 24, '#ffc9c9', { fontStyle: 'bold', strokeThickness: 3 }));
    add(txt(this, 190, 14, `● ${s.gold} gold`, 24, '#ffe7a3', { fontStyle: 'bold', strokeThickness: 3 }));
    add(txt(this, 380, 18, `Seed ${s.seed}`, 16, '#e4dcff', { fontStyle: 'bold', strokeThickness: 2 }));
    add(txt(this, 560, 18, 'Choose a glowing node. Scroll or drag to look ahead.', 16, '#f0e8ff', { strokeThickness: 2 }));
    add(button(this, W - 250, 28, `Deck (${s.deck.length})`, () => this.scene.launch('Deck', { mode: 'view' }), 180, 40) as unknown as Phaser.GameObjects.Container);
    menuButton(this);
    this.input.keyboard?.on('keydown-ESC', () => { if (!this.scene.isActive('Menu')) this.scene.launch('Menu', { from: 'Map' }); });
    // legend
    const items = Object.values(NODE_STYLE);
    items.forEach((st, i) => {
      add(this.add.circle(30, 100 + i * 34, 13, st.color));
      add(txt(this, 30, 101 + i * 34, st.glyph, 14).setOrigin(0.5));
      add(txt(this, 52, 91 + i * 34, st.label, 16, '#d4d0ee'));
    });
  }
}
