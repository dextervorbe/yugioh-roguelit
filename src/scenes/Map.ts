import * as Phaser from 'phaser';
import { NodeType } from '../core/map';
import { fightBackgroundKey } from '../backgrounds';
import { G, route } from '../state';
import { txt, W } from '../ui';

const CINZEL = '"Cinzel", "Times New Roman", serif';
const PIXEL = '"Pixelify Sans", "Trebuchet MS", sans-serif';
const CREAM = '#fff4d6';

type Icon = { glyph: string } | { path: string; width: number; size: number; legendPath: string; legendWidth: number };

interface NodeLook { title: string; legend: string; color: string; light: string; dark: string; desc: string; icon: Icon }

const LOOK: Record<NodeType, NodeLook> = {
  duel: {
    title: 'Duel', legend: 'Duel', color: '#d9772b', light: '#f2a35c', dark: '#7a3a0c',
    desc: 'A standard duel. Win to pick 1 of 3 new cards and earn gold.',
    icon: { path: 'M4 4l11 11M20 4L9 15M13 17l4-4M11 17l-4-4M16 16l3 3M8 16l-3 3', width: 2.2, size: 28, legendPath: 'M4 4l11 11M20 4L9 15M16 16l3 3M8 16l-3 3', legendWidth: 2.6 },
  },
  elite: {
    title: 'Elite Duel', legend: 'Elite', color: '#c8323c', light: '#ec6a72', dark: '#5e0f16',
    desc: 'A tougher rival. Win for more gold and a pick of stronger cards.',
    icon: { path: 'M4 3l3 7M20 3l-3 7M7 9h10a2 2 0 0 1 2 2v2a7 7 0 0 1-14 0v-2a2 2 0 0 1 2-2zM8.5 13l2 1M15.5 13l-2 1M10 18h4', width: 2, size: 30, legendPath: 'M4 3l3 7M20 3l-3 7M7 9h10a2 2 0 0 1 2 2v2a7 7 0 0 1-14 0v-2a2 2 0 0 1 2-2z', legendWidth: 2.4 },
  },
  event: {
    title: 'Mystery Event', legend: 'Event', color: '#2a9bb5', light: '#63c8dc', dark: '#0d4656',
    desc: 'Something unknown. Could be gold, healing, or a card at a price.',
    icon: { glyph: '?' },
  },
  shop: {
    title: 'Card Shop', legend: 'Shop', color: '#c99522', light: '#f0c757', dark: '#6b4a08',
    desc: 'Buy cards, or pay to remove a card from your deck.',
    icon: { glyph: '$' },
  },
  rest: {
    title: 'Campfire', legend: 'Rest', color: '#2f9a5a', light: '#5fcb88', dark: '#0f4a26',
    desc: 'Heal 30% of your max HP, or remove a card from your deck.',
    icon: { path: 'M12 2c2 3 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-2.5-.5-4.5 1-7.5zM4 21l16-3M4 18l16 3', width: 2, size: 28, legendPath: 'M12 2c2 3 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-2.5-.5-4.5 1-7.5zM4 21l16-3', legendWidth: 2.4 },
  },
  treasure: {
    title: 'Treasure', legend: 'Treasure', color: '#b8892a', light: '#e8c066', dark: '#5a3d06',
    desc: 'An unguarded chest. Free gold and a pick of 3 cards.',
    icon: { path: 'M3 11h18v9H3zM3 11a9 6 0 0 1 18 0M10 13h4v3h-4zM3 15h7M14 15h7', width: 2, size: 28, legendPath: 'M3 11h18v9H3zM3 11a9 6 0 0 1 18 0M10 13h4v3h-4z', legendWidth: 2.4 },
  },
  boss: {
    title: 'Act Boss', legend: 'Boss', color: '#7a35c4', light: '#b07ef0', dark: '#30105a',
    desc: 'The final duel of the act. Win to clear the act.',
    icon: { path: 'M3 18h18M4 16L3 7l5 4 4-7 4 7 5-4-1 9zM13.3 13a1.3 1.3 0 1 1-2.6 0a1.3 1.3 0 1 1 2.6 0', width: 1.8, size: 44, legendPath: 'M3 18h18M4 16L3 7l5 4 4-7 4 7 5-4-1 9z', legendWidth: 2.4 },
  },
};
const LEGEND_ORDER: NodeType[] = ['duel', 'elite', 'event', 'shop', 'rest', 'treasure', 'boss'];

const ROW_H = 105, TOP = 120;
/** How far the island painting moves for each pixel the map scrolls. */
const PARALLAX = 0.3;
const HUD_L = 78, HUD_R = W - 78, HUD_H = 52;
const DEPTH = { bg: -20, vignette: -15, edges: 0, nodes: 1, frame: 45, tip: 50, hud: 100 };

/** Canvas textures are painted at 2x and shown at half scale, so they stay sharp. */
const RES = 2;

type Ctx = CanvasRenderingContext2D;
type NodeState = 'open' | 'done' | 'locked';

function paint(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: Ctx) => void): string {
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.createCanvas(key, Math.ceil(w * RES), Math.ceil(h * RES))!;
  const ctx = tex.getContext();
  ctx.scale(RES, RES);
  draw(ctx);
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number | number[]) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function disc(ctx: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeIcon(ctx: Ctx, d: string, cx: number, cy: number, size: number, width: number, color = CREAM) {
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(d));
  ctx.restore();
}

function drawTypeIcon(ctx: Ctx, icon: Icon, cx: number, cy: number, legend: boolean) {
  if ('glyph' in icon) {
    ctx.save();
    ctx.font = `900 ${legend ? 15 : 28}px ${CINZEL}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = CREAM;
    if (!legend) { ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowOffsetY = 2; }
    ctx.fillText(icon.glyph, cx, cy + 1);
    ctx.restore();
  } else if (legend) strokeIcon(ctx, icon.legendPath, cx, cy, 16, icon.legendWidth);
  else strokeIcon(ctx, icon.path, cx, cy, icon.size, icon.width);
}

const nodeSize = (t: NodeType) => (t === 'boss' ? 84 : 54);
const NODE_PAD = 20;

function nodeTexture(scene: Phaser.Scene, type: NodeType, state: NodeState): string {
  const look = LOOK[type];
  const size = nodeSize(type), box = size + NODE_PAD * 2;
  return paint(scene, `mapnode_${type}_${state}`, box, box, (ctx) => {
    const c = box / 2, R = size / 2;
    if (state === 'locked') ctx.filter = 'saturate(0.6) brightness(0.86)';
    if (state === 'open') disc(ctx, c, c, R + 3, '#f3d78a');
    else {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
      disc(ctx, c, c, R + 3, '#3a2a10');
      ctx.restore();
    }
    disc(ctx, c, c, R, type === 'boss' ? '#e7c7ff' : state === 'open' ? '#fff4d6' : '#c9a24a');
    const r = R - 3, d = r * 2, gy = c - 0.12 * d;
    const grad = ctx.createRadialGradient(c, gy, 0, c, gy, 0.8 * d);
    grad.addColorStop(0, look.light); grad.addColorStop(0.55, look.color); grad.addColorStop(1, look.dark);
    disc(ctx, c, c, r, grad);
    drawTypeIcon(ctx, look.icon, c, c, false);
  });
}

function glowTexture(scene: Phaser.Scene, size: number): string {
  const box = size + 80;
  return paint(scene, `mapnode_glow_${size}`, box, box, (ctx) => {
    const c = box / 2, inner = size / 2 + 3;
    const grad = ctx.createRadialGradient(c, c, inner - 2, c, c, inner + 30);
    grad.addColorStop(0, 'rgba(255,220,120,0.9)');
    grad.addColorStop(1, 'rgba(255,220,120,0)');
    disc(ctx, c, c, inner + 30, grad);
  });
}

function checkTexture(scene: Phaser.Scene): string {
  return paint(scene, 'mapnode_check', 26, 26, (ctx) => {
    disc(ctx, 13, 13, 12, '#f3d78a');
    disc(ctx, 13, 13, 10, '#1f6b3a');
    strokeIcon(ctx, 'M4 12l5 5L20 6', 13, 13, 12, 4);
  });
}

/**
 * The painting's four stone corner pieces, cut away from the sky and sea behind them so they can stay
 * pinned to the screen while the island scrolls. Only stone connected to the image corner is kept.
 */
function frameCorners(scene: Phaser.Scene, bgKey: string): string[] {
  const keys = ['tl', 'tr', 'bl', 'br'].map((k) => `map_frame_${k}`);
  if (keys.every((k) => scene.textures.exists(k))) return keys;
  const src = scene.textures.get(bgKey).getSourceImage() as HTMLImageElement;
  const size = Math.round(src.width * 150 / 1024);
  keys.forEach((key, k) => {
    const right = k % 2 === 1, bottom = k >= 2;
    const tex = scene.textures.createCanvas(key, size, size)!;
    const ctx = tex.getContext();
    ctx.drawImage(src, right ? src.width - size : 0, bottom ? src.height - size : 0, size, size, 0, 0, size, size);
    const img = ctx.getImageData(0, 0, size, size), d = img.data;
    const stone = (p: number) => d[p * 4] >= d[p * 4 + 2] + 8 && !(d[p * 4] > 200 && d[p * 4 + 1] > 200 && d[p * 4 + 2] > 170);
    const keep = new Uint8Array(size * size);
    const cx = right ? size - 1 : 0, cy = bottom ? size - 1 : 0;
    const stack: number[] = [];
    for (let t = 0; t < size; t++) stack.push(cy * size + t, t * size + cx);
    while (stack.length) {
      const p = stack.pop()!;
      if (keep[p] || !stone(p)) continue;
      keep[p] = 1;
      const x = p % size, y = (p - x) / size;
      if (x > 0) stack.push(p - 1);
      if (x < size - 1) stack.push(p + 1);
      if (y > 0) stack.push(p - size);
      if (y < size - 1) stack.push(p + size);
    }
    for (let p = 0; p < size * size; p++) if (!keep[p]) d[p * 4 + 3] = 0;
    ctx.putImageData(img, 0, 0);
    tex.refresh();
  });
  return keys;
}

export class MapScene extends Phaser.Scene {
  constructor() { super('Map'); }

  create() {
    const run = G.run!; const s = run.s; const m = s.map;
    const worldH = TOP + (m.rows + 1) * ROW_H + 80;
    const viewH = () => this.scale.gameSize.height;
    const maxScroll = () => Math.max(0, worldH - viewH());
    const cam = this.cameras.main;
    cam.setBounds(0, 0, W, worldH);

    const rnd = new Phaser.Math.RandomDataGenerator([String(s.seed)]);
    const pos = m.nodes.map((n) => ({
      x: n.type === 'boss' ? W / 2 : 300 + n.col * 113 + rnd.between(-18, 18),
      y: worldH - 90 - n.row * ROW_H + (n.type === 'boss' ? -20 : rnd.between(-14, 14)),
    }));
    const path = s.path ?? [];
    const visited = new Set(path);
    const reachable = new Set(run.reachable());

    // Island painting: it scrolls slower than the nodes, so the castle shows when you look at the boss.
    const bgKey = fightBackgroundKey('map');
    const bg = this.textures.exists(bgKey) ? this.add.image(W / 2, 0, bgKey).setOrigin(0.5, 0).setScrollFactor(1, PARALLAX).setDepth(DEPTH.bg) : null;
    bg?.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    const corners = bg ? frameCorners(this, bgKey).map((key, k) =>
      this.add.image(0, 0, key).setOrigin(k % 2, k >= 2 ? 1 : 0).setScrollFactor(1, 0).setDepth(DEPTH.frame)) : [];
    const vignette = this.add.image(W / 2, 0, paint(this, 'map_vignette', 256, 256, (ctx) => {
      const grad = ctx.createRadialGradient(128, 141, 0, 128, 141, 190);
      grad.addColorStop(0.55, 'rgba(5,8,25,0)');
      grad.addColorStop(1, 'rgba(5,8,25,0.45)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 256, 256);
    })).setOrigin(0.5, 0).setScrollFactor(1, 0).setDepth(DEPTH.vignette);

    this.drawEdges(pos, path, reachable, worldH);

    let dragged = false;
    m.nodes.forEach((n, i) => {
      const open = reachable.has(i);
      const state: NodeState = open ? 'open' : visited.has(i) || n.type === 'boss' ? 'done' : 'locked';
      const c = this.add.container(pos[i].x, pos[i].y).setDepth(DEPTH.nodes);
      if (open) {
        const glow = this.add.image(0, 0, glowTexture(this, nodeSize(n.type))).setScale(1 / RES);
        c.add(glow);
        this.tweens.add({ targets: glow, alpha: { from: 0.55, to: 1 }, scale: { from: 0.92 / RES, to: 1.12 / RES }, yoyo: true, repeat: -1, duration: 800, ease: 'Sine.easeInOut' });
      }
      const img = this.add.image(0, 0, nodeTexture(this, n.type, state)).setScale(1 / RES);
      c.add(img);
      if (visited.has(i) && n.type !== 'boss') {
        const off = nodeSize(n.type) / 2 - 5;
        c.add(this.add.image(off, off, checkTexture(this)).setScale(1 / RES));
      }
      const box = (nodeSize(n.type) + NODE_PAD * 2) * RES;
      img.setInteractive({ hitArea: new Phaser.Geom.Circle(box / 2, box / 2, (nodeSize(n.type) / 2 + 3) * RES), hitAreaCallback: Phaser.Geom.Circle.Contains, useHandCursor: open });
      const hover = () => {
        this.tweens.add({ targets: c, scale: 1.12, duration: 150, ease: 'Quad.easeOut' });
        this.showTip(i, pos[i], open ? 'open' : visited.has(i) ? 'done' : 'locked');
      };
      img.on('pointerover', () => { if (!dragged) hover(); });
      img.on('pointerout', () => {
        this.tweens.add({ targets: c, scale: 1, duration: 150, ease: 'Quad.easeOut' });
        this.hideTip();
      });
      img.on('pointerup', () => {
        if (dragged) return;
        if (open) { if (run.enter(i)) route(this); } else hover();
      });
    });

    // Start a little above the current row, then scroll with the wheel or by dragging.
    const focusRow = s.current >= 0 ? m.nodes[s.current].row : 0;
    const focusScroll = () => Phaser.Math.Clamp(worldH - 90 - focusRow * ROW_H - viewH() * 0.7, 0, maxScroll());
    let browsed = false;
    cam.scrollY = focusScroll();
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      browsed = true;
      cam.scrollY = Phaser.Math.Clamp(cam.scrollY + dy, 0, maxScroll());
      this.hideTip();
    });
    let dragY: number | null = null, startY = 0;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => { dragY = p.y; startY = p.y; dragged = false; });
    this.input.on('pointerup', () => { dragY = null; this.time.delayedCall(0, () => { dragged = false; }); });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (dragY === null || !p.isDown) return;
      if (Math.abs(p.y - startY) > 8) { dragged = true; browsed = true; this.hideTip(); }
      cam.scrollY = Phaser.Math.Clamp(cam.scrollY - (p.y - dragY), 0, maxScroll()); dragY = p.y;
    });

    const pill = this.scrollPill();
    const layout = () => {
      const gw = this.scale.gameSize.width, gh = viewH();
      if (bg) {
        const src = bg.texture.getSourceImage() as { width: number; height: number };
        bg.setScale(Math.max((gh + maxScroll() * PARALLAX) / src.height, gw / src.width));
      }
      vignette.setDisplaySize(gw, gh);
      const left = (W - gw) / 2;
      corners.forEach((c, k) => c.setPosition(k % 2 ? left + gw : left, k >= 2 ? gh : 0));
      pill.setY(gh - 22 - 17);
      cam.scrollY = browsed ? Phaser.Math.Clamp(cam.scrollY, 0, maxScroll()) : focusScroll();
    };
    layout();
    this.scale.on('resize', layout);
    this.events.once('shutdown', () => this.scale.off('resize', layout));

    this.hud();
    this.legend();
    this.input.keyboard?.on('keydown-ESC', () => this.openMenu());
  }

  private drawEdges(pos: { x: number; y: number }[], path: number[], reachable: Set<number>, worldH: number) {
    const s = G.run!.s, m = s.map;
    const walked = new Set<string>();
    for (let k = 1; k < path.length; k++) walked.add(`${path[k - 1]}>${path[k]}`);
    const g = this.add.graphics().setDepth(DEPTH.edges);
    const radius = (i: number) => nodeSize(m.nodes[i].type) / 2 + 3;

    const line = (x1: number, y1: number, x2: number, y2: number, kind: 'locked' | 'open' | 'walked') => {
      const solid = kind === 'walked';
      const width = solid ? 5 : 4;
      const color = kind === 'locked' ? 0xe8c878 : kind === 'open' ? 0xfff1b8 : 0xffd76a;
      const alpha = kind === 'locked' ? 0.8 : 1;
      const len = Math.hypot(x2 - x1, y2 - y1);
      const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
      const segs: [number, number][] = [];
      if (solid) segs.push([0, len]);
      else for (let t = 0; t < len; t += 18) segs.push([t, Math.min(len, t + 10)]);
      for (const [dy, w, col, a] of [[1.5, width + 1, 0x000000, 0.45 * alpha], [0, width, color, alpha]]) {
        g.lineStyle(w, col, a);
        for (const [t0, t1] of segs) g.lineBetween(x1 + ux * t0, y1 + uy * t0 + dy, x1 + ux * t1, y1 + uy * t1 + dy);
      }
    };
    const edge = (a: { x: number; y: number }, b: { x: number; y: number }, ra: number, rb: number, kind: 'locked' | 'open' | 'walked') => {
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len <= ra + rb) return;
      const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
      line(a.x + ux * ra, a.y + uy * ra, b.x - ux * rb, b.y - uy * rb, kind);
    };

    m.nodes.forEach((n, i) => n.next.forEach((j) => {
      const kind = walked.has(`${i}>${j}`) ? 'walked' : i === s.current && reachable.has(j) ? 'open' : 'locked';
      edge(pos[i], pos[j], radius(i), radius(j), kind);
    }));
    // Trails in from the bottom of the island to the first floor.
    const sway = [-18, 14, -10, 20];
    m.nodes.forEach((n, i) => {
      if (n.row !== 0) return;
      const from = { x: pos[i].x + sway[n.col % sway.length], y: worldH + 10 };
      const kind = path[0] === i ? 'walked' : s.current < 0 ? 'open' : 'locked';
      edge(from, pos[i], 0, radius(i), kind);
    });
  }

  private tip: Phaser.GameObjects.Container | null = null;

  private showTip(i: number, at: { x: number; y: number }, status: 'open' | 'done' | 'locked') {
    this.hideTip();
    const n = G.run!.s.map.nodes[i];
    const look = LOOK[n.type];
    const w = 230, pad = 12, inner = w - 28;
    const c = this.add.container(0, 0).setDepth(DEPTH.tip);
    const title = txt(this, 14 + 18, pad, look.title.toUpperCase(), 16, CREAM, { fontFamily: CINZEL, fontStyle: 'bold', strokeThickness: 0 });
    const desc = txt(this, 14, title.y + title.height + 6, look.desc, 14, '#e8dcc0', { fontFamily: PIXEL, strokeThickness: 0, wordWrap: { width: inner } });
    desc.setLineSpacing(2);
    const [label, col] = status === 'done' ? ['Already cleared', '#9fe0b4'] : status === 'open' ? ['Click to travel here', '#ffd76a'] : ['Not reachable from your position', '#a9a3b8'];
    const st = txt(this, 14, desc.y + desc.height + 6, label, 13, col, { fontFamily: PIXEL, strokeThickness: 0 });
    const h = st.y + st.height + pad;
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.35).fillRoundedRect(0, 6, w, h, 8);
    g.fillStyle(0x0e1026, 0.94).fillRoundedRect(0, 0, w, h, 8).lineStyle(2, 0xc9a24a, 1).strokeRoundedRect(0, 0, w, h, 8);
    const dotY = title.y + title.height / 2;
    g.fillStyle(0xf3d78a, 1).fillCircle(14 + 6, dotY, 7).fillStyle(Phaser.Display.Color.HexStringToColor(look.color).color, 1).fillCircle(14 + 6, dotY, 5);
    c.add([g, title, desc, st]);

    const cam = this.cameras.main;
    const left = cam.scrollX + 10, right = cam.scrollX + this.scale.gameSize.width - 10;
    const r = nodeSize(n.type) / 2;
    const screenY = at.y - cam.scrollY;
    const x = Phaser.Math.Clamp(at.x - w / 2, left, right - w);
    const y = screenY - r - 14 - h < HUD_H + 8 ? at.y + r + 14 : at.y - r - 14 - h;
    c.setPosition(x, y);
    this.tip = c;
  }

  private hideTip() { this.tip?.destroy(); this.tip = null; }

  private openMenu() { if (!this.scene.isActive('Menu')) this.scene.launch('Menu', { from: 'Map' }); }

  private hud() {
    const s = G.run!.s;
    const fix = <T extends Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T, d = 1) => { o.setScrollFactor(1, 0); o.setDepth(DEPTH.hud + d); return o; };
    const hw = HUD_R - HUD_L, m = 20;
    fix(this.add.image(HUD_L - m, 0, paint(this, `map_hud_${hw}`, hw + m * 2, HUD_H + m, (ctx) => {
      const x = m, w = hw, h = HUD_H, r = 10;
      const shape = () => { ctx.beginPath(); ctx.moveTo(x, -1); ctx.lineTo(x, h - r); ctx.arcTo(x, h, x + r, h, r); ctx.lineTo(x + w - r, h); ctx.arcTo(x + w, h, x + w, h - r, r); ctx.lineTo(x + w, -1); };
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(20,24,52,.96)'); grad.addColorStop(1, 'rgba(10,12,30,.94)');
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
      shape(); ctx.closePath(); ctx.fillStyle = grad; ctx.fill(); ctx.restore();
      shape();
      ctx.strokeStyle = '#c9a24a'; ctx.lineWidth = 2; ctx.stroke();
    })).setOrigin(0, 0).setScale(1 / RES), 0);

    const cy = HUD_H / 2;
    const font = (size: number, color: string, bold = true) => ({ fontFamily: PIXEL, fontStyle: bold ? 'bold' : 'normal', strokeThickness: 0, fontSize: `${size}px`, color });
    let x = HUD_L + 14;
    fix(this.add.image(x + 10, cy, paint(this, 'map_heart', 20, 20, (ctx) => {
      ctx.scale(20 / 24, 20 / 24); ctx.fillStyle = '#ff6b81'; ctx.fill(new Path2D('M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z'));
    })).setScale(1 / RES));
    x += 28;
    const hp = fix(txt(this, x, cy, `${s.hp}/${s.maxHp}`, 22, '#ff9aa8', font(22, '#ff9aa8')).setOrigin(0, 0.5));
    x += hp.width + 18;
    const divider = (at: number) => {
      const g = fix(this.add.graphics());
      g.fillStyle(0x3fd0e8, 0.25).fillRect(at - 2, cy - 3, 38, 6);
      g.fillStyle(0x3fd0e8, 1).fillRect(at, cy - 1, 34, 2);
      return at + 34 + 18;
    };
    x = divider(x);
    const coin = fix(this.add.graphics());
    coin.fillStyle(0xb8860b, 1).fillCircle(x + 9, cy, 9).fillStyle(0xf7d46a, 1).fillCircle(x + 8, cy - 1, 7.5).fillStyle(0xfff1b0, 0.7).fillCircle(x + 6, cy - 3, 2.5);
    x += 26;
    const gold = fix(txt(this, x, cy, `${s.gold} gold`, 22, '#f7d46a', font(22, '#f7d46a')).setOrigin(0, 0.5));
    x += gold.width + 18;
    x = divider(x);
    const floor = s.current >= 0 ? s.map.nodes[s.current].row + 1 : 0;
    const parts: [string, string, boolean][] = [['Floor ', '#e8dcc0', false], [String(floor), CREAM, true], [` · Seed ${s.seed}`, '#e8dcc0', false]];
    for (const [str, col, bold] of parts) {
      const t = fix(txt(this, x, cy, str, 16, col, font(16, col, bold)).setOrigin(0, 0.5));
      x += t.width;
    }

    let right = HUD_R - 14;
    const menu = this.hudButton(right, cy, 'Menu', 'grey', () => this.openMenu());
    right -= menu + 10;
    const deck = this.hudButton(right, cy, `Deck (${s.deck.length})`, 'purple', () => this.scene.launch('Deck', { mode: 'view' }));
    right -= deck + 18;

    const reach = G.run!.reachable();
    const hint = s.current < 0 ? 'Choose a glowing node to begin.'
      : reach.length > 0 && reach.every((i) => s.map.nodes[i].type === 'boss') ? 'The boss awaits — prepare your deck.'
      : 'Choose your next glowing node.';
    const left = x + 18;
    const ht = fix(txt(this, (left + right) / 2, cy, hint, 15, CREAM, { fontFamily: CINZEL, fontStyle: '600', strokeThickness: 0 }).setOrigin(0.5));
    let str = hint;
    while (ht.width > right - left && str.length > 4) { str = str.slice(0, -2); ht.setText(str.trimEnd() + '…'); }
  }

  /** Draws a HUD button whose right edge sits at `right`. Returns its width. */
  private hudButton(right: number, cy: number, label: string, style: 'purple' | 'grey', onClick: () => void): number {
    const fix = <T extends Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T, d: number) => { o.setScrollFactor(1, 0); o.setDepth(DEPTH.hud + d); return o; };
    const t = fix(txt(this, 0, cy, label, 17, CREAM, { fontFamily: CINZEL, fontStyle: 'bold', strokeThickness: 0 }).setOrigin(0, 0.5), 3);
    const h = 38, w = Math.ceil(16 + 18 + 8 + t.width + 16), m = 14;
    const x = right - w;
    t.setX(x + 16 + 18 + 8);
    const purple = style === 'purple';
    const icon = purple ? 'deck' : 'menu';
    const tex = (hover: boolean) => paint(this, `map_btn_${style}_${w}_${hover ? 1 : 0}`, w + m * 2, h + m * 2, (ctx) => {
      if (hover) ctx.filter = 'brightness(1.15)';
      const grad = ctx.createLinearGradient(0, m, 0, m + h);
      grad.addColorStop(0, purple ? '#7b3fd6' : '#3a3f58'); grad.addColorStop(1, purple ? '#4e1f99' : '#22263a');
      ctx.save();
      if (purple) { ctx.shadowColor = 'rgba(160,90,255,.55)'; ctx.shadowBlur = 12; }
      roundRect(ctx, m + 1, m + 1, w - 2, h - 2, 8); ctx.fillStyle = grad; ctx.fill();
      ctx.restore();
      ctx.strokeStyle = purple ? '#d7b6ff' : '#8a8fa8'; ctx.lineWidth = 2; ctx.stroke();
      if (icon === 'deck') {
        ctx.save(); ctx.translate(m + 16, m + h / 2 - 9); ctx.scale(18 / 24, 18 / 24);
        ctx.strokeStyle = CREAM; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(5, 3, 12, 17, 2); ctx.stroke();
        ctx.stroke(new Path2D('M19 6v14a1 1 0 0 1-1 1H8'));
        ctx.restore();
      } else strokeIcon(ctx, 'M4 6h16M4 12h16M4 18h16', m + 16 + 9, m + h / 2, 18, 2.4);
    });
    const img = fix(this.add.image(x - m, cy - h / 2 - m, tex(false)).setOrigin(0, 0).setScale(1 / RES), 2);
    const hover = tex(true);
    const zone = fix(this.add.zone(x + w / 2, cy, w, h).setInteractive({ useHandCursor: true }), 4);
    zone.on('pointerover', () => { img.setTexture(hover); img.setY(cy - h / 2 - m - 1); });
    zone.on('pointerout', () => { img.setTexture(tex(false)); img.setY(cy - h / 2 - m); });
    zone.on('pointerup', onClick);
    return w;
  }

  private legend() {
    const x = 98, y = 70, w = 146, pad = 12, row = 26, gap = 9, m = 16;
    const h = pad * 2 + LEGEND_ORDER.length * row + (LEGEND_ORDER.length - 1) * gap;
    const key = paint(this, 'map_legend', w + m * 2, h + m * 2, (ctx) => {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6;
      const grad = ctx.createLinearGradient(0, m, 0, m + h);
      grad.addColorStop(0, '#e9d3a2'); grad.addColorStop(1, '#d6b97c');
      roundRect(ctx, m, m, w, h, 6); ctx.fillStyle = grad; ctx.fill();
      ctx.restore();
      // Inner glow along the parchment edge.
      ctx.save(); roundRect(ctx, m, m, w, h, 6); ctx.clip();
      ctx.shadowColor = 'rgba(120,80,20,.35)'; ctx.shadowBlur = 18;
      ctx.strokeStyle = '#000'; ctx.lineWidth = 20; roundRect(ctx, m - 10, m - 10, w + 20, h + 20, 14); ctx.stroke();
      ctx.restore();
      roundRect(ctx, m + 1, m + 1, w - 2, h - 2, 6); ctx.strokeStyle = '#8a6a30'; ctx.lineWidth = 2; ctx.stroke();
      LEGEND_ORDER.forEach((t, i) => {
        const cx = m + 14 + row / 2, cy = m + pad + i * (row + gap) + row / 2;
        disc(ctx, cx, cy, row / 2, '#3a2a10');
        disc(ctx, cx, cy, row / 2 - 2, LOOK[t].color);
        drawTypeIcon(ctx, LOOK[t].icon, cx, cy, true);
      });
    });
    this.add.image(x - m, y - m, key).setOrigin(0, 0).setScale(1 / RES).setScrollFactor(1, 0).setDepth(DEPTH.hud);
    LEGEND_ORDER.forEach((t, i) => {
      const cy = y + pad + i * (row + gap) + row / 2;
      txt(this, x + 14 + row + 10, cy, LOOK[t].legend, 15, '#2b1d0a', { fontFamily: CINZEL, fontStyle: 'bold', strokeThickness: 0 })
        .setOrigin(0, 0.5).setScrollFactor(1, 0).setDepth(DEPTH.hud + 1);
    });
  }

  private scrollPill(): Phaser.GameObjects.Container {
    const label = txt(this, 0, 0, 'Scroll or drag to look ahead', 14, '#e8dcc0', { fontFamily: PIXEL, strokeThickness: 0 }).setOrigin(0, 0.5);
    const w = Math.ceil(16 + 16 + 8 + label.width + 16), h = 34;
    const g = this.add.graphics();
    g.fillStyle(0x0e1026, 0.86).fillRoundedRect(-w, -h / 2, w, h, h / 2).lineStyle(1, 0xc9a24a, 1).strokeRoundedRect(-w, -h / 2, w, h, h / 2);
    const icon = this.add.image(-w + 16 + 8, 0, paint(this, 'map_scroll_icon', 16, 16, (ctx) => strokeIcon(ctx, 'M12 3v18M6 9l6-6 6 6M6 15l6 6 6-6', 8, 8, 16, 2.2, '#e8dcc0'))).setScale(1 / RES);
    label.setX(-w + 16 + 16 + 8);
    return this.add.container(W - 110, 0, [g, icon, label]).setScrollFactor(1, 0).setDepth(DEPTH.hud);
  }
}
