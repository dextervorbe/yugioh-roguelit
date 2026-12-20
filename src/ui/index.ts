import * as Phaser from 'phaser';
import { CardDef, kwList } from '../core/defs';
import { Content } from '../core/content';
import { SETS, tex } from '../render/art';
import { cardArtKey } from '../render/cards';

export const W = 1280, H = 720;
/** Pixel titles, buttons, and short labels. */
export const FONT_TITLE = '"Roboto Condensed", "Arial Narrow", sans-serif';
/** Sentences, numbers, and card abilities. */
export const FONT_BODY = '"Source Sans 3", "Segoe UI", sans-serif';
export const FONT = FONT_BODY;
export const COLORS = { bg: 0x0d0b1a, panel: 0x1b1733, gold: 0xf5c84c, text: '#f5f0ff', dim: '#d4ccea', hp: 0xe5484d, block: 0x5ea8ff, energy: 0x8b5cf6 };

const liveText = new Set<Phaser.GameObjects.Text>();

/**
 * The board in layout units (1280×720, grown to the window's shape).
 * The canvas itself is this times ZOOM, so it draws at the screen's real pixel density.
 */
export const view = { width: W, height: H };
let ZOOM = 1;
export const viewZoom = () => ZOOM;

/** How many pixels to rasterize per layout pixel, so glyphs land 1:1 on screen pixels. */
export function textResolutionFor(_game: Phaser.Game) {
  return Math.max(1, Math.ceil(ZOOM * 2) / 2);
}

function sharpen(t: Phaser.GameObjects.Text) {
  const resolution = textResolutionFor(t.scene.game);
  if (t.style.resolution !== resolution) t.setResolution(resolution);
  t.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/** Redraw every live label after the window scale changes. */
export function refreshTextQuality(game: Phaser.Game) {
  for (const t of liveText) {
    if (!t.active || !t.scene) { liveText.delete(t); continue; }
    sharpen(t);
  }
}

export const txt = (s: Phaser.Scene, x: number, y: number, str: string, size = 20, color = COLORS.text, style: Partial<Phaser.Types.GameObjects.Text.TextStyle> = {}) => {
  const t = s.add.text(x, y, str, {
    fontFamily: FONT_BODY,
    fontSize: `${size}px`,
    color,
    stroke: '#140c22',
    strokeThickness: size >= 36 ? 4 : 2,
    resolution: textResolutionFor(s.game),
    ...style,
  });
  sharpen(t);
  liveText.add(t);
  t.once('destroy', () => liveText.delete(t));
  return t;
};

/** Card names, screen titles, and buttons. Uppercase pixel lettering. */
export const heading = (s: Phaser.Scene, x: number, y: number, str: string, size = 20, color = COLORS.text, style: Partial<Phaser.Types.GameObjects.Text.TextStyle> = {}) =>
  txt(s, x, y, str, size, color, { fontFamily: FONT_TITLE, fontStyle: 'bold', ...style });

export const wait = (s: Phaser.Scene, ms: number) => new Promise<void>((r) => s.time.delayedCall(ms, r));
export const tween = (s: Phaser.Scene, cfg: Phaser.Types.Tweens.TweenBuilderConfig) =>
  new Promise<void>((r) => s.tweens.add({ ...cfg, onComplete: () => r() }));

/** Simple button: rounded rect + label, hover and disabled states. */
export function button(s: Phaser.Scene, x: number, y: number, label: string, onClick: () => void, w = 200, h = 50, color = 0x6d28d9) {
  const c = s.add.container(x, y);
  const bg = s.add.graphics();
  const draw = (fill: number, alpha = 1) => { bg.clear().fillStyle(fill, alpha).fillRoundedRect(-w / 2, -h / 2, w, h, 12).lineStyle(2, 0xffffff, 0.35).strokeRoundedRect(-w / 2, -h / 2, w, h, 12); };
  draw(color);
  const t = heading(s, 0, 0, label, 22).setOrigin(0.5);
  c.add([bg, t]);
  c.setSize(w, h).setInteractive({ useHandCursor: true });
  let enabled = true;
  c.on('pointerover', () => enabled && draw(Phaser.Display.Color.IntegerToColor(color).brighten(20).color));
  c.on('pointerout', () => draw(enabled ? color : 0x3f3f46));
  c.on('pointerup', () => enabled && onClick());
  return Object.assign(c, {
    setEnabled(v: boolean) { enabled = v; draw(v ? color : 0x3f3f46, v ? 1 : 0.7); t.setAlpha(v ? 1 : 0.5); return c; },
    setLabel(v: string) { t.setText(v); return c; },
  });
}

/** End Turn control from the provided button, drawn a little under its 182×64 size so it sits by the hand. */
export function endTurnButton(s: Phaser.Scene, x: number, y: number, onClick: () => void) {
  const SCALE = 0.82;
  const W0 = 182, H0 = 64;
  const c = s.add.container(x, y);
  const design = s.add.container(0, 0).setScale(SCALE);
  const plate = s.add.graphics();
  const decor = s.add.graphics();
  const label = txt(s, 0, 1, 'End Turn', 24, '#f6f7f6', {
    fontFamily: '"Fira Sans", "Trebuchet MS", sans-serif',
    fontStyle: 'bold',
    stroke: '#100c09',
    strokeThickness: 4,
  }).setOrigin(0.5);

  const tone = (hex: number, enabled: boolean, hover: boolean) => {
    const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
    if (!enabled) {
      const yv = Math.round((r * 0.3 + g * 0.59 + b * 0.11) * 0.65);
      return (yv << 16) | (yv << 8) | yv;
    }
    if (!hover) return hex;
    const lift = (n: number) => Math.min(255, Math.round(n * 1.18));
    return (lift(r) << 16) | (lift(g) << 8) | lift(b);
  };

  const chamfer = (inset: number, cut: number, top: number, bot: number) => {
    const x0 = -W0 / 2 + inset, y0 = -H0 / 2 + inset;
    const w = W0 - inset * 2, h = H0 - inset * 2;
    plate.fillGradientStyle(top, top, bot, bot, 1);
    plate.beginPath();
    plate.moveTo(x0 + cut, y0);
    plate.lineTo(x0 + w - cut, y0);
    plate.lineTo(x0 + w, y0 + cut);
    plate.lineTo(x0 + w, y0 + h - cut);
    plate.lineTo(x0 + w - cut, y0 + h);
    plate.lineTo(x0 + cut, y0 + h);
    plate.lineTo(x0, y0 + h - cut);
    plate.lineTo(x0, y0 + cut);
    plate.closePath();
    plate.fillPath();
  };

  const poly = (pts: number[][], color: number, stroke = false) => {
    decor.fillStyle(color, 1);
    decor.beginPath();
    decor.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) decor.lineTo(pts[i][0], pts[i][1]);
    decor.closePath();
    decor.fillPath();
    if (stroke) {
      decor.lineStyle(3, 0x100c09, 1);
      decor.strokePath();
    }
  };

  const rot = (x: number, y: number, deg: number, ox: number, oy: number): [number, number] => {
    const r = deg * Math.PI / 180;
    const c0 = Math.cos(r), s0 = Math.sin(r);
    return [ox + x * c0 - y * s0, oy + x * s0 + y * c0];
  };

  const draw = (enabled: boolean, hover: boolean) => {
    const col = (hex: number) => tone(hex, enabled, hover);
    plate.clear();
    decor.clear();
    chamfer(0, 12, col(0xecce81), col(0xa8560f));
    chamfer(5, 9, col(0x2c0806), col(0x2c0806));
    chamfer(7, 8, col(0xfb852e), col(0xc03a08));
    chamfer(8.5, 7, col(0xd00402), col(0x760000));

    const stud = (cx: number) => {
      plate.fillStyle(col(0xecce81), 1).fillTriangle(cx, -8, cx - 6, 0, cx + 6, 0);
      plate.fillStyle(col(0xa8560f), 1).fillTriangle(cx, 8, cx - 6, 0, cx + 6, 0);
    };
    stud(-W0 / 2);
    stud(W0 / 2);

    const spur = (ox: number, oy: number, flip: boolean, body: number, facet: number) => {
      const map = (pts: number[][]) => pts.map(([px, py]) => {
        const yv = flip ? 22 - py : py;
        return [ox + px, oy + yv] as [number, number];
      });
      poly(map([[0, 12], [2, 6], [7, 9], [14, 5], [13, 10], [20, 9], [22, 0], [28, 4], [37, 12], [41, 21], [37, 19], [31, 13], [29, 14]]), col(body));
      poly(map([[22, 0], [28, 4], [37, 12], [41, 21], [37, 17], [27, 9]]), col(facet));
    };
    spur(W0 / 2 - 37, -H0 / 2 - 9, false, 0xd8a945, 0xecce81);
    spur(W0 / 2 - 37, H0 / 2 - 13, true, 0xd8a945, 0xa8560f);

    const row = 33 + 10 + label.width;
    const iconX = -row / 2 + 16.5;
    label.setX(-row / 2 + 33 + 10 + label.width / 2);
    const sword = (deg: number) => {
      const p = (pts: number[][]) => pts.map(([px, py]) => rot(px, py, deg, iconX, 0));
      poly(p([[0, -21], [3.6, -16], [3.6, 6], [-3.6, 6], [-3.6, -16]]), col(0xf6f7f6), true);
      poly(p([[0, -21], [3.6, -16], [3.6, 6], [0, 6]]), col(0xb9b9a3));
      poly(p([[-7.5, 6], [7.5, 6], [7.5, 10], [2, 10], [2, 16.5], [3, 16.5], [3, 21], [-3, 21], [-3, 16.5], [-2, 16.5], [-2, 10], [-7.5, 10]]), col(0xf7d040), true);
    };
    sword(-45);
    sword(45);
    label.setAlpha(enabled ? 1 : 0.8);
  };

  draw(true, false);
  design.add([plate, decor, label]);
  c.add(design);
  c.setSize(W0 * SCALE, H0 * SCALE).setInteractive({ useHandCursor: true });
  let enabled = true;
  let over = false;
  const baseY = y;
  c.on('pointerover', () => { if (!enabled) return; over = true; draw(true, true); });
  c.on('pointerout', () => { over = false; c.y = baseY; draw(enabled, false); });
  c.on('pointerdown', () => { if (enabled) c.y = baseY + 2 * SCALE; });
  c.on('pointerup', () => { c.y = baseY; if (enabled) onClick(); });
  return Object.assign(c, {
    setEnabled(v: boolean) { enabled = v; if (!v) c.y = baseY; draw(v, v && over); return c; },
  });
}

export const CARD_W = 164, CARD_H = 246;
/** Shorter face used in the hand. The full card still opens on hover. */
export const HAND_W = 156, HAND_H = 118;
const GOLD = 0xc6a15a;
const VIOLET = 0x7c3aed;

/** Same card face for every deck. Blue-Eyes swaps the purple chrome for ice, silver, and a little gold. */
function cardTone(content: Content, def: CardDef) {
  const blueEyes = def.tags?.includes('dragon')
    || content.characters.some((ch) => ch.id === 'kiba' && ch.starterDeck.includes(def.id));
  if (!blueEyes) {
    return { border: GOLD, inner: VIOLET, badge: 0x2a1848, ring: GOLD, glow: VIOLET, shade: 0x07060f, type: '#e6d3a1', name: '#f6f0e4', cost: '#fff6d8' };
  }
  return { border: 0xb9cce0, inner: 0x7eb6e8, badge: 0x123454, ring: 0xd4c48a, glow: 0x6eb6ff, shade: 0x071422, type: '#d5e6f4', name: '#eef4fb', cost: '#f7fbff' };
}

/** Cover a rectangle with the illustration. The crop stays inside that rectangle. */
function placeArt(s: Phaser.Scene, key: string, cx: number, cy: number, frameW: number, frameH: number) {
  const src = s.textures.get(key).getSourceImage() as { width: number; height: number };
  const scale = Math.max(frameW / src.width, frameH / src.height);
  const cropW = Math.min(src.width, frameW / scale);
  const cropH = Math.min(src.height, frameH / scale);
  const img = s.add.image(cx, cy, key);
  img.setCrop((src.width - cropW) / 2, (src.height - cropH) / 2, cropW, cropH);
  img.setScale(scale);
  return img;
}

const CHARCOAL = 0x0b0816;
const READABLE = '#F5F0FF';
/** How dark the name band and ability panel are over the painting. Bright art needs this to keep text legible. */
const TEXT_BAND_ALPHA = 0.86;

/** Dark name band on top and ability panel at the bottom, with a soft fade into the art above the panel. */
function textBands(g: Phaser.GameObjects.Graphics, left: number, top: number, w: number, h: number, nameBand: number, panelTop: number, fade: number) {
  g.fillStyle(CHARCOAL, TEXT_BAND_ALPHA).fillRect(left, top, w, nameBand);
  g.fillGradientStyle(CHARCOAL, CHARCOAL, CHARCOAL, CHARCOAL, 0, 0, TEXT_BAND_ALPHA, TEXT_BAND_ALPHA).fillRect(left, panelTop - fade, w, fade);
  g.fillStyle(CHARCOAL, TEXT_BAND_ALPHA).fillRect(left, panelTop, w, top + h - panelTop);
}

/** A card face as a Container, origin at its centre. The hand, shop, and rewards all use this. */
export function cardView(s: Phaser.Scene, content: Content, def: CardDef, x = 0, y = 0, cost = def.cost): Phaser.GameObjects.Container {
  const c = s.add.container(x, y);
  const left = -CARD_W / 2, top = -CARD_H / 2;
  const tone = cardTone(content, def);

  const glow = s.add.graphics();
  glow.fillStyle(tone.glow, 0.22).fillRoundedRect(left - 10, top - 10, CARD_W + 20, CARD_H + 20, 14);
  glow.lineStyle(5, tone.glow, 0.4).strokeRoundedRect(left - 7, top - 7, CARD_W + 14, CARD_H + 14, 12);
  glow.lineStyle(2, tone.ring, 0.95).strokeRoundedRect(left - 3, top - 3, CARD_W + 6, CARD_H + 6, 10);
  glow.setAlpha(0);
  c.add(glow);

  const nameLeft = left + 36;
  const nameWidth = CARD_W - 52;
  const nameSize = def.name.length > 22 ? 14 : def.name.length > 16 ? 15 : 16;
  const nameText = heading(s, nameLeft + nameWidth / 2, top + 8, def.name.toUpperCase(), nameSize, tone.name, { wordWrap: { width: nameWidth }, align: 'center', strokeThickness: 3 }).setOrigin(0.5, 0);
  const nameBand = Math.max(40, nameText.height + 16);

  const body = cardBody(content, def);
  const textWidth = CARD_W - 32;
  const bottomPad = 14;
  let bodySize = 15;
  const bodyText = txt(s, 0, 0, body, bodySize, READABLE, { wordWrap: { width: textWidth, useAdvancedWrap: true }, align: 'center', lineSpacing: Math.round(bodySize * 0.4), strokeThickness: 2 }).setOrigin(0.5, 1);
  const roomFor = () => CARD_H - nameBand - 26 - bottomPad;
  const fitBody = (spacing: number) => {
    bodyText.setFontSize(bodySize).setLineSpacing(Math.round(bodySize * spacing)).setWordWrapWidth(textWidth, true);
  };
  while (bodyText.height > roomFor() && bodySize > 13) {
    bodySize -= 1;
    fitBody(0.4);
  }
  if (bodyText.height > roomFor()) fitBody(0.35);
  while (bodyText.height > roomFor() && bodySize > 11) {
    bodySize -= 1;
    fitBody(0.35);
  }
  bodyText.setY(top + CARD_H - bottomPad);
  const typeY = bodyText.y - bodyText.height - 16;
  const typeLabel = def.type === 'mage' ? 'MAGE' : def.type === 'summon' ? 'MONSTER' : def.type === 'trap' ? 'TRAP' : def.type === 'power' ? 'POWER' : 'SPELL';
  const typeText = heading(s, 0, typeY, typeLabel, 13, tone.type, { strokeThickness: 0 }).setOrigin(0.5);
  const textShade = typeY - 14;

  const artKey = cardArtKey(def.id);
  const painted = s.textures.exists(artKey);
  const base = s.add.graphics();
  base.fillStyle(CHARCOAL, 1).fillRoundedRect(left, top, CARD_W, CARD_H, 8);
  c.add(base);
  if (painted) {
    c.add(placeArt(s, artKey, 0, 0, CARD_W, CARD_H));
  } else {
    const summonArt = def.effects.find((e) => e.kind === 'summon');
    if (summonArt) {
      const u = content.unit(summonArt.unitId!);
      const key = SETS[u.art] ? tex(s, `${u.art}_idle`) : 'cr_' + u.art;
      const openTop = top + nameBand;
      const openH = Math.max(36, textShade - openTop);
      const img = s.add.image(0, openTop + openH / 2, key, 0);
      img.setScale(Math.min((openH - 8) / img.height, (CARD_W - 28) / img.width));
      c.add(img);
    }
  }

  const shade = s.add.graphics();
  textBands(shade, left, top, CARD_W, CARD_H, nameBand, textShade, 18);
  shade.lineStyle(2, tone.border, 1).strokeRoundedRect(left + 1, top + 1, CARD_W - 2, CARD_H - 2, 8);
  shade.lineStyle(1, tone.inner, 0.9).strokeRoundedRect(left + 4, top + 4, CARD_W - 8, CARD_H - 8, 6);
  c.add(shade);

  const bx = left + 18, by = top + nameBand / 2;
  const badge = s.add.graphics();
  badge.fillStyle(tone.badge, 1).fillCircle(bx, by, 13);
  badge.lineStyle(2, tone.ring, 1).strokeCircle(bx, by, 13);
  c.add(badge);
  c.add(txt(s, bx, by, String(cost), 16, tone.cost, { fontStyle: 'bold', strokeThickness: 0 }).setOrigin(0.5));
  nameText.setY(top + (nameBand - nameText.height) / 2);
  c.add(nameText);
  c.add(typeText);
  c.add(bodyText);

  c.setData('glow', glow);
  c.setSize(CARD_W, CARD_H);
  return c;
}

/** Hand face: cost, name, artwork, and type. The ability is left for the hover card. */
export function handCard(s: Phaser.Scene, content: Content, def: CardDef, x = 0, y = 0, cost = def.cost): Phaser.GameObjects.Container {
  const c = s.add.container(x, y);
  const left = -HAND_W / 2, top = -HAND_H / 2;
  const tone = cardTone(content, def);

  const glow = s.add.graphics();
  glow.fillStyle(tone.glow, 0.22).fillRoundedRect(left - 8, top - 8, HAND_W + 16, HAND_H + 16, 12);
  glow.lineStyle(4, tone.glow, 0.45).strokeRoundedRect(left - 5, top - 5, HAND_W + 10, HAND_H + 10, 10);
  glow.setAlpha(0);
  c.add(glow);

  const nameWidth = HAND_W - 46;
  const nameSize = def.name.length > 18 ? 11 : 13;
  const nameText = heading(s, left + 34 + nameWidth / 2, top + 6, def.name.toUpperCase(), nameSize, tone.name, { wordWrap: { width: nameWidth }, align: 'center', strokeThickness: 2 }).setOrigin(0.5, 0);
  const nameBand = Math.min(36, Math.max(26, nameText.height + 10));

  const typeLabel = def.type === 'mage' ? 'MAGE' : def.type === 'summon' ? 'MONSTER' : def.type === 'trap' ? 'TRAP' : def.type === 'power' ? 'POWER' : 'SPELL';
  const typeText = heading(s, 0, top + HAND_H - 14, typeLabel, 11, tone.type, { strokeThickness: 0 }).setOrigin(0.5);
  const chipW = Math.max(54, typeText.width + 16);
  const chipH = 16;

  const base = s.add.graphics();
  base.fillStyle(CHARCOAL, 1).fillRoundedRect(left, top, HAND_W, HAND_H, 8);
  c.add(base);
  const artKey = cardArtKey(def.id);
  if (s.textures.exists(artKey)) c.add(placeArt(s, artKey, 0, 0, HAND_W, HAND_H));

  const shade = s.add.graphics();
  shade.fillStyle(CHARCOAL, TEXT_BAND_ALPHA).fillRect(left, top, HAND_W, nameBand);
  shade.fillStyle(CHARCOAL, 0.82).fillRoundedRect(-chipW / 2, typeText.y - chipH / 2, chipW, chipH, 4);
  shade.lineStyle(2, tone.border, 1).strokeRoundedRect(left + 1, top + 1, HAND_W - 2, HAND_H - 2, 8);
  shade.lineStyle(1, tone.inner, 0.9).strokeRoundedRect(left + 4, top + 4, HAND_W - 8, HAND_H - 8, 6);
  c.add(shade);

  const bx = left + 14, by = top + 14;
  const badge = s.add.graphics();
  badge.fillStyle(tone.badge, 1).fillCircle(bx, by, 12);
  badge.lineStyle(2, tone.ring, 1).strokeCircle(bx, by, 12);
  c.add(badge);
  const costText = txt(s, bx, by, String(cost), 14, tone.cost, { fontStyle: 'bold', strokeThickness: 0 }).setOrigin(0.5);
  c.add(costText);
  c.setData('costText', costText);
  nameText.setY(top + (nameBand - nameText.height) / 2);
  c.add(nameText);
  c.add(typeText);

  c.setData('glow', glow);
  c.setSize(HAND_W, HAND_H);
  return c;
}

function cardBody(content: Content, def: CardDef) {
  let body = def.text;
  const summon = def.effects.find((e) => e.kind === 'summon');
  if (summon) {
    const u = content.unit(summon.unitId!);
    const k = kwList(u.keywords).filter((w) => !new RegExp(`\\b${w}\\b(?! (?:cards|monsters))`).test(body));
    if (k.length) body += '\n' + k.join(', ');
  }
  return body;
}

export const SHOP_CARD_W = 150, SHOP_CARD_H = 240;
const SHOP_TYPE: Record<string, { label: string; color: number }> = {
  spell: { label: 'SPELL', color: 0x1fa58f }, trap: { label: 'TRAP', color: 0xc8508c },
  summon: { label: 'MONSTER', color: 0xd38b2c }, mage: { label: 'MONSTER', color: 0xd38b2c }, power: { label: 'POWER', color: 0x8b5cf6 },
};

/**
 * Merchant card face, origin at its centre: cost badge and name on top, a 134x80 art strip, the type pill, then the description.
 * The badge and border take the card type's colour. The caller adds the price and the hover.
 */
export function shopCard(s: Phaser.Scene, content: Content, def: CardDef, x = 0, y = 0): Phaser.GameObjects.Container {
  const c = s.add.container(x, y);
  const w = SHOP_CARD_W, h = SHOP_CARD_H, left = -w / 2, top = -h / 2, pad = 8;
  const type = SHOP_TYPE[def.type] ?? SHOP_TYPE.spell;
  const typeCss = '#' + type.color.toString(16).padStart(6, '0');

  const glow = s.add.graphics().setAlpha(0);
  glow.fillStyle(type.color, 0.35).fillRoundedRect(left - 8, top - 8, w + 16, h + 16, 16);
  const frame = s.add.graphics();
  frame.fillStyle(0x120c1f, 0.96).fillRoundedRect(left, top, w, h, 10);
  frame.lineStyle(3, type.color, 1).strokeRoundedRect(left + 1.5, top + 1.5, w - 3, h - 3, 10);
  c.add([glow, frame]);

  const bx = left + pad + 14, by = top + pad + 14;
  const badge = s.add.graphics();
  badge.fillStyle(0x1d1530, 1).fillCircle(bx, by, 14).lineStyle(2.5, type.color, 1).strokeCircle(bx, by, 14);
  c.add(badge);
  c.add(heading(s, bx, by, String(def.cost), 16, '#fff6d8').setOrigin(0.5));

  const nameLeft = bx + 14 + 7, nameW = w / 2 - pad - nameLeft;
  let nameSize = 12;
  const name = heading(s, nameLeft, by, def.name.toUpperCase(), nameSize, '#f6f0e4', { wordWrap: { width: nameW, useAdvancedWrap: true }, lineSpacing: 0 }).setOrigin(0, 0.5);
  while (name.height > nameSize * 2.6 && nameSize > 8) { nameSize -= 1; name.setFontSize(nameSize); }
  c.add(name);

  const artTop = top + pad + 28 + pad, artW = w - 16, artH = 80;
  const artKey = cardArtKey(def.id);
  if (s.textures.exists(artKey)) c.add(placeArt(s, artKey, 0, artTop + artH / 2, artW, artH));
  else c.add(s.add.rectangle(0, artTop + artH / 2, artW, artH, 0x2a2340));
  const artEdge = s.add.graphics();
  artEdge.lineStyle(1, 0xffffff, 0.18).strokeRoundedRect(-artW / 2, artTop, artW, artH, 4);
  c.add(artEdge);

  const pillY = artTop + artH + 6 + 10;
  const pillText = heading(s, 0, pillY, type.label, 12, typeCss).setOrigin(0.5);
  const pillW = pillText.width + 22;
  const pill = s.add.graphics();
  pill.fillStyle(0x0b0816, 1).fillRoundedRect(-pillW / 2, pillY - 10, pillW, 20, 10).lineStyle(1.5, type.color, 1).strokeRoundedRect(-pillW / 2, pillY - 10, pillW, 20, 10);
  c.add([pill, pillText]);

  const descTop = pillY + 10 + 5, descH = top + h - pad - descTop, descW = w - 16;
  let descSize = 11;
  const desc = txt(s, 0, descTop + descH / 2, cardBody(content, def), descSize, READABLE, { wordWrap: { width: descW, useAdvancedWrap: true }, align: 'center', lineSpacing: 1 }).setOrigin(0.5);
  while (desc.height > descH && descSize > 8) { descSize -= 1; desc.setFontSize(descSize); }
  c.add(desc);

  c.setData('glow', glow);
  c.setSize(w, h);
  return c;
}

/** Width of the inspection card that floats above the hand. Height keeps the card's proportions. */
export const PREVIEW_W = 300;
export const PREVIEW_H = Math.round(PREVIEW_W * CARD_H / CARD_W);

/**
 * A large reading copy of a card. Same name, cost, art, type, and ability as the hand card.
 * The painting fills the card. The ability is drawn on a charcoal panel over it.
 */
export function cardReadout(s: Phaser.Scene, content: Content, def: CardDef, x = W / 2, y = 28 + PREVIEW_H / 2, cost = def.cost): Phaser.GameObjects.Container {
  const c = s.add.container(x, y).setDepth(1600);
  const w = PREVIEW_W, h = PREVIEW_H;
  const left = -w / 2, top = -h / 2;
  const tone = cardTone(content, def);
  const pad = 14;

  const nameWidth = w - 78;
  const nameSize = def.name.length > 22 ? 18 : 20;
  const nameText = heading(s, left + 58 + nameWidth / 2, top + 12, def.name.toUpperCase(), nameSize, tone.name, { wordWrap: { width: nameWidth }, align: 'center', strokeThickness: 3 }).setOrigin(0.5, 0);
  const nameBand = Math.max(52, nameText.height + 20);

  const body = cardBody(content, def);
  const textWidth = w - pad * 2;
  let bodySize = 18;
  const bodyText = txt(s, 0, 0, body, bodySize, READABLE, { wordWrap: { width: textWidth, useAdvancedWrap: true }, align: 'center', lineSpacing: Math.round(bodySize * 0.42), strokeThickness: 2 }).setOrigin(0.5, 0);
  const maxBody = Math.round(h * 0.46);
  while (bodyText.height > maxBody && bodySize > 16) {
    bodySize -= 1;
    bodyText.setFontSize(bodySize).setLineSpacing(Math.round(bodySize * 0.42)).setWordWrapWidth(textWidth, true);
  }
  const typeLabel = def.type === 'mage' ? 'MAGE' : def.type === 'summon' ? 'MONSTER' : def.type === 'trap' ? 'TRAP' : def.type === 'power' ? 'POWER' : 'SPELL';
  const typeText = heading(s, 0, 0, typeLabel, 16, tone.type, { strokeThickness: 0 }).setOrigin(0.5, 0);
  const panelH = pad + typeText.height + 8 + bodyText.height + pad;
  const panelTop = top + h - panelH;
  typeText.setY(panelTop + pad);
  bodyText.setY(typeText.y + typeText.height + 8);

  const base = s.add.graphics();
  base.fillStyle(CHARCOAL, 1).fillRoundedRect(left, top, w, h, 12);
  c.add(base);
  const artKey = cardArtKey(def.id);
  if (s.textures.exists(artKey)) c.add(placeArt(s, artKey, 0, 0, w, h));

  const shade = s.add.graphics();
  textBands(shade, left, top, w, h, nameBand, panelTop, 28);
  shade.lineStyle(3, tone.border, 1).strokeRoundedRect(left + 1, top + 1, w - 2, h - 2, 12);
  shade.lineStyle(2, tone.inner, 0.95).strokeRoundedRect(left + 6, top + 6, w - 12, h - 12, 9);
  c.add(shade);

  const bx = left + 28, by = top + nameBand / 2;
  const badge = s.add.graphics();
  badge.fillStyle(tone.badge, 1).fillCircle(bx, by, 18);
  badge.lineStyle(2, tone.ring, 1).strokeCircle(bx, by, 18);
  c.add(badge);
  c.add(txt(s, bx, by, String(cost), 22, tone.cost, { fontStyle: 'bold', strokeThickness: 0 }).setOrigin(0.5));
  nameText.setY(top + (nameBand - nameText.height) / 2);
  c.add(nameText);
  c.add(typeText);
  c.add(bodyText);
  c.setSize(w, h);
  return c;
}

/**
 * "Choose 1 Card" overlay. It uses the same card face as the hand and does not touch the hand itself.
 * Cards that the ability cannot take are shown, but they do not accept a click.
 */
export function openCardChoice(
  scene: Phaser.Scene,
  content: Content,
  cards: { def: CardDef; selectable: boolean }[],
  onPick: (index: number) => void,
  onPass: () => void,
  title = 'Choose 1 Card',
): Phaser.GameObjects.Container {
  const layer = scene.add.container(0, 0).setDepth(2000);
  const dim = scene.add.rectangle(W / 2, H / 2, 8000, 8000, 0x04010f, 0.78).setInteractive();
  layer.add(dim);
  layer.add(heading(scene, W / 2, 118, title, 36, '#f6f0e4').setOrigin(0.5));
  const any = cards.some((c) => c.selectable);
  if (!any) layer.add(txt(scene, W / 2, 158, 'None of these can be taken. They go back into the deck.', 16, '#c4b5fd').setOrigin(0.5));

  const gap = 28;
  const natural = cards.length * CARD_W + Math.max(0, cards.length - 1) * gap;
  const scale = Math.min(1, (W - 80) / Math.max(natural, 1));
  const row = natural * scale;
  let closed = false;
  const finish = (fn: () => void) => {
    if (closed) return;
    closed = true;
    fn();
  };
  cards.forEach((card, i) => {
    const x = W / 2 - row / 2 + (CARD_W * scale) / 2 + i * (CARD_W + gap) * scale;
    const face = cardView(scene, content, card.def, x, 390).setScale(scale);
    face.setAlpha(card.selectable ? 1 : 0.45);
    layer.add(face);
    const glow = face.getData('glow') as Phaser.GameObjects.Graphics | undefined;
    if (!card.selectable) return;
    face.setInteractive({ useHandCursor: true });
    face.on('pointerover', () => {
      if (closed) return;
      scene.tweens.killTweensOf(face);
      scene.tweens.add({ targets: face, scale: scale * 1.08, y: 372, duration: 140, ease: 'Sine.easeOut' });
      if (glow) glow.setAlpha(1);
      face.setDepth(2);
    });
    face.on('pointerout', () => {
      if (closed) return;
      scene.tweens.killTweensOf(face);
      scene.tweens.add({ targets: face, scale, y: 390, duration: 140, ease: 'Sine.easeOut' });
      if (glow) glow.setAlpha(0);
      face.setDepth(1);
    });
    face.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (closed) return;
      if (p.wasTouch) { read(i); return; }
      finish(() => onPick(i));
    });
  });
  // Phones confirm twice: a tap opens a large copy to read, and its button makes the pick.
  let reading: Phaser.GameObjects.Container | null = null;
  const confirmLabel = /^Discard/.test(title) ? 'Discard' : /^Summon/.test(title) ? 'Summon' : 'Take card';
  const read = (i: number) => {
    reading?.destroy();
    const r = scene.add.container(0, 0);
    const shade = scene.add.rectangle(W / 2, H / 2, 8000, 8000, 0x04010f, 0.7).setInteractive();
    shade.on('pointerup', () => { r.destroy(); reading = null; });
    const y = 28 + PREVIEW_H / 2;
    const face = cardReadout(scene, content, cards[i].def, W / 2, y);
    const by = y + PREVIEW_H / 2 + 40;
    const pick = button(scene, W / 2 - 84, by, confirmLabel, () => finish(() => onPick(i)), 150, 54, 0xb45309);
    const back = button(scene, W / 2 + 84, by, 'Back', () => { r.destroy(); reading = null; }, 150, 54, 0x3f3f46);
    r.add([shade, face, pick, back]);
    layer.add(r);
    reading = r;
  };
  if (!any) {
    const back = button(scene, W / 2, 600, 'Return to deck', () => finish(onPass), 240, 52, 0x3f3f46);
    layer.add(back);
  }
  return layer;
}

/** Yes or no, shown over the fight. Used for an optional card ability. */
export function openYesNo(
  scene: Phaser.Scene,
  title: string,
  detail: string,
  onYes: () => void,
  onNo: () => void,
): Phaser.GameObjects.Container {
  const layer = scene.add.container(0, 0).setDepth(2000);
  layer.add(scene.add.rectangle(W / 2, H / 2, 8000, 8000, 0x04010f, 0.78).setInteractive());
  layer.add(heading(scene, W / 2, 220, title, 36, '#f6f0e4').setOrigin(0.5));
  layer.add(txt(scene, W / 2, 290, detail, 20, '#e4dcff', { wordWrap: { width: 760 }, align: 'center' }).setOrigin(0.5));
  let closed = false;
  const finish = (fn: () => void) => {
    if (closed) return;
    closed = true;
    fn();
  };
  layer.add(button(scene, W / 2 - 130, 380, 'Activate', () => finish(onYes), 220, 56));
  layer.add(button(scene, W / 2 + 130, 380, 'Skip', () => finish(onNo), 220, 56, 0x3f3f46));
  return layer;
}

/**
 * Pointed health bar from the provided design. `w` stretches the middle;
 * the tips stay the same shape. Block sits just past the right tip.
 */
export function bar(s: Phaser.Scene, w: number, _color: number) {
  const H0 = 24;
  const plate = s.add.graphics();
  const trailG = s.add.graphics();
  const fillG = s.add.graphics();
  const label = txt(s, 0, 0, '', 16, '#ffffff', {
    fontFamily: '"Fira Sans", "Trebuchet MS", sans-serif',
    fontStyle: 'bold',
    stroke: '#0b0604',
    strokeThickness: 3,
  }).setOrigin(0.5);
  const blockText = txt(s, w / 2 + 8, 0, '', 13, '#d7ecff', {
    fontFamily: '"Fira Sans", "Trebuchet MS", sans-serif',
    fontStyle: 'bold',
    stroke: '#0b0604',
    strokeThickness: 3,
  }).setOrigin(0, 0.5).setVisible(false);
  const c = s.add.container(0, 0, [plate, trailG, fillG, label, blockText]);

  const hex = (insetX: number, insetY: number, point: number): [number, number][] => {
    const hw = (w - insetX * 2) / 2;
    const hh = (H0 - insetY * 2) / 2;
    const k = Math.min(point, hw - 0.5);
    return [
      [-hw + k, -hh], [hw - k, -hh], [hw, 0],
      [hw - k, hh], [-hw + k, hh], [-hw, 0],
    ];
  };
  const fillPoly = (g: Phaser.GameObjects.Graphics, pts: [number, number][]) => {
    if (pts.length < 3) return;
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    g.fillPath();
  };
  const clipEdge = (
    pts: [number, number][],
    inside: (p: [number, number]) => boolean,
    cross: (a: [number, number], b: [number, number]) => [number, number],
  ) => {
    const out: [number, number][] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const aIn = inside(a);
      const bIn = inside(b);
      if (aIn) out.push(a);
      if (aIn !== bIn) out.push(cross(a, b));
    }
    return out;
  };
  const clipLeft = (pts: [number, number][], xMax: number) => clipEdge(
    pts,
    (p) => p[0] <= xMax,
    (a, b) => {
      const t = (xMax - a[0]) / (b[0] - a[0]);
      return [xMax, a[1] + (b[1] - a[1]) * t];
    },
  );
  const clipBand = (pts: [number, number][], y0: number, y1: number) => clipEdge(
    clipEdge(pts, (p) => p[1] >= y0, (a, b) => {
      const t = (y0 - a[1]) / (b[1] - a[1]);
      return [a[0] + (b[0] - a[0]) * t, y0];
    }),
    (p) => p[1] <= y1,
    (a, b) => {
      const t = (y1 - a[1]) / (b[1] - a[1]);
      return [a[0] + (b[0] - a[0]) * t, y1];
    },
  );
  const mix = (from: number, to: number, t: number) => {
    const ch = (shift: number) => {
      const a = (from >> shift) & 255;
      const b = (to >> shift) & 255;
      return Math.round(a + (b - a) * t);
    };
    return (ch(16) << 16) | (ch(8) << 8) | ch(0);
  };
  const goldAt = (t: number) => {
    if (t < 0.49) return mix(0xdce2a7, 0xc89353, t / 0.49);
    if (t < 0.51) return mix(0xc89353, 0xf5b054, (t - 0.49) / 0.02);
    return mix(0xf5b054, 0xaf5017, (t - 0.51) / 0.49);
  };

  plate.fillStyle(0x0b0604, 1);
  fillPoly(plate, hex(-1.95, -1.5, 11.25));
  const frame = hex(0, 0, 10);
  const slices = 12;
  for (let i = 0; i < slices; i++) {
    const y0 = -H0 / 2 + (H0 * i) / slices;
    const y1 = -H0 / 2 + (H0 * (i + 1)) / slices;
    plate.fillStyle(goldAt((i + 0.5) / slices), 1);
    fillPoly(plate, clipBand(frame, y0, y1));
  }
  plate.fillStyle(0x0b0604, 1);
  fillPoly(plate, hex(2.6, 2, 8.33));
  plate.fillStyle(0x3a0a12, 1);
  fillPoly(plate, hex(3.9, 3, 7.5));

  const well = hex(3.9, 3, 7.5);
  const wellLeft = -((w - 7.8) / 2);
  const wellWidth = w - 7.8;
  const motion = { fill: 1, trail: 1 };
  let primed = false;
  let pulsing = false;

  const paintMeter = () => {
    const cut = (ratio: number) => clipLeft(well, wellLeft + wellWidth * ratio);
    trailG.clear();
    fillG.clear();
    if (motion.trail > 0) {
      trailG.fillStyle(0xffd9a0, 1);
      fillPoly(trailG, cut(motion.trail));
    }
    if (motion.fill > 0) {
      const body = cut(motion.fill);
      fillG.fillStyle(0xf5112a, 1);
      fillPoly(fillG, body);
      fillG.fillStyle(0xd20d25, 1);
      fillPoly(fillG, clipBand(body, -9, -9 + 3.2));
      const gx = wellLeft + 6;
      if (wellLeft + wellWidth * motion.fill > gx) {
        const gy = -9 + 4.75;
        const ang = -50 * Math.PI / 180;
        const cs = Math.cos(ang), sn = Math.sin(ang);
        const hw = 2.5, hh = 0.75;
        const corners: [number, number][] = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]
          .map(([x, y]) => [gx + x * cs - y * sn, gy + x * sn + y * cs]);
        fillG.fillStyle(0xffffff, 0.6);
        fillPoly(fillG, corners);
      }
    }
  };

  const pulse = (low: boolean) => {
    if (low && !pulsing) {
      pulsing = true;
      s.tweens.add({ targets: fillG, alpha: 0.65, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    } else if (!low && pulsing) {
      pulsing = false;
      s.tweens.killTweensOf(fillG);
      fillG.setAlpha(1);
    }
  };

  c.once('destroy', () => {
    s.tweens.killTweensOf(motion);
    s.tweens.killTweensOf(fillG);
  });

  return Object.assign(c, {
    set(v: number, max: number, block = 0) {
      const current = Math.max(0, Math.min(v, max));
      const ratio = max > 0 ? current / max : 0;
      const next = ratio > 0 ? Math.max(ratio, 0.07) : 0;
      label.setText(`${current}/${max}`);
      blockText.setText(block > 0 ? `🛡${block}` : '').setVisible(block > 0);
      pulse(ratio > 0 && ratio <= 0.25);
      if (!primed) {
        primed = true;
        motion.fill = next;
        motion.trail = next;
        paintMeter();
        return c;
      }
      s.tweens.killTweensOf(motion);
      if (next >= motion.trail) {
        s.tweens.add({ targets: motion, fill: next, trail: next, duration: 160, ease: 'Cubic.easeOut', onUpdate: paintMeter });
      } else {
        s.tweens.add({ targets: motion, fill: next, duration: 160, ease: 'Cubic.easeOut', onUpdate: paintMeter });
        s.tweens.add({ targets: motion, trail: next, delay: 350, duration: 450, ease: 'Cubic.easeIn', onUpdate: paintMeter });
      }
      return c;
    },
  });
}

/** Floating number / word that pops, rises, and fades. */
export function floatText(s: Phaser.Scene, x: number, y: number, str: string, color: string, size = 30) {
  const t = txt(s, x, y, str, size, color, { fontStyle: 'bold', strokeThickness: 4 }).setOrigin(0.5).setDepth(1000).setScale(0.92);
  s.tweens.add({ targets: t, scale: 1, duration: 160, ease: 'Back.easeOut' });
  s.tweens.add({ targets: t, y: y - 44, duration: 640, ease: 'Cubic.easeOut' });
  s.tweens.add({ targets: t, alpha: 0, delay: 360, duration: 280, ease: 'Sine.easeIn', onComplete: () => t.destroy() });
}

/**
 * Grow the 1280×720 board so its shape matches the window. FIT then fills the
 * window exactly, and the extra space is background rather than a black bar.
 */
export function syncGameToWindow(game: Phaser.Game) {
  const parent = game.scale.parentSize;
  if (parent.width < 2 || parent.height < 2) return;
  const aspect = parent.width / parent.height;
  const width = aspect > W / H ? Math.max(W, Math.round(H * aspect)) : W;
  const height = aspect > W / H ? H : Math.max(H, Math.round(W / aspect));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.round(parent.width * dpr), ph = Math.round(parent.height * dpr);
  view.width = width;
  view.height = height;
  ZOOM = pw / width;
  if (game.scale.gameSize.width === pw && game.scale.gameSize.height === ph) return;
  game.scale.setGameSize(pw, ph);
}

/** Cameras whose scene scrolls vertically itself (the map). frameScene leaves their scrollY alone. */
const ownsScrollY = new WeakSet<Phaser.Cameras.Scene2D.Camera>();
export function keepScrollY(cam: Phaser.Cameras.Scene2D.Camera) { ownsScrollY.add(cam); }

/**
 * Keep the board centred in a window that is wider or taller than 16:9,
 * zoomed so one layout pixel covers ZOOM canvas pixels. Origin 0 keeps scroll = top-left of the view.
 */
export function frameScene(scene: Phaser.Scene) {
  const x = (W - view.width) / 2;
  const y = (H - view.height) / 2;
  for (const cam of scene.cameras?.cameras ?? []) {
    cam.setOrigin(0, 0).setZoom(ZOOM);
    if (ownsScrollY.has(cam)) cam.scrollX = x;
    else cam.setScroll(x, y);
  }
}

/** Starfield-ish background shared by scenes. It covers the whole window, not only the board. */
export function backdrop(s: Phaser.Scene, top = 0x1a1238, bottom = 0x07060f) {
  const g = s.add.graphics().setScrollFactor(1, 0);
  const draw = () => {
    const gw = Math.max(W, view.width);
    const gh = Math.max(H, view.height);
    const x = (W - gw) / 2;
    g.clear();
    g.fillGradientStyle(top, top, bottom, bottom, 1).fillRect(x, 0, gw, gh);
    const rnd = new Phaser.Math.RandomDataGenerator(['bg']);
    for (let i = 0; i < 110; i++) {
      g.fillStyle(0xffffff, rnd.realInRange(0.1, 0.55)).fillCircle(rnd.between(Math.floor(x), Math.floor(x + gw)), rnd.between(0, Math.floor(gh * 0.7)), rnd.realInRange(0.5, 1.6));
    }
  };
  draw();
  s.scale.on('resize', draw);
  s.events.once('shutdown', () => s.scale.off('resize', draw));
  return g;
}

/** Small "Menu" button in the top-right corner that opens the pause menu over the current scene. */
export function menuButton(s: Phaser.Scene, x = W - 70, y = 28) {
  const b = button(s, x, y, '☰ Menu', () => s.scene.launch('Menu', { from: s.scene.key }), 120, 40, 0x3f3f46);
  (b as unknown as Phaser.GameObjects.Container).setScrollFactor(1, 0).setDepth(1500);
  return b;
}
