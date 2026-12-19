import * as Phaser from 'phaser';

/**
 * Art registry. Two kinds of visuals:
 *  - strip sets: the owner's repacked sprite strips (placeholder art), loaded as spritesheets with a
 *    per-strip pivot from the .strip.json sidecar;
 *  - procedural creatures: original monsters drawn with Graphics at boot, so the game has a full cast
 *    without extra art files.
 */
export interface StripMeta { cellWidth: number; cellHeight: number; frames: number; pivot: [number, number]; fps: number; loop: boolean; kind: string; action: string }

import { metas as rawMetas, pngs, portraits } from './strips';
const metas = rawMetas as Record<string, StripMeta>;

export const STRIPS: Record<string, { url: string; meta: StripMeta }> = {};
for (const [path, url] of Object.entries(pngs)) {
  const key = path.split('/').pop()!.replace('.png', '');
  const meta = metas[path.replace('.png', '.strip.json')];
  if (meta) STRIPS[key] = { url, meta };
}

/** Per strip-set display settings. */
export const SETS: Record<string, { scale: number; anims: Record<string, string> }> = {
  white_dragon: { scale: 1.42, anims: { idle: 'idle', summon: 'land', attack: 'attack_charge', cast: 'roar', hurt: 'hurt', death: 'death' } },
  azure_eyes: { scale: 1.05, anims: { idle: 'idle', summon: 'land', attack: 'attack', cast: 'cast' } },
  ultimate_dragon: { scale: 1.1, anims: { idle: 'idle', summon: 'land', attack: 'attack', cast: 'attack', hurt: 'hurt', death: 'death' } },
  hex_apprentice: { scale: 1.35, anims: { idle: 'idle', attack: 'attack', cast: 'cast', hurt: 'hurt', death: 'death' } },
  magician_girl: { scale: 1.2, anims: { idle: 'idle', summon: 'cast', attack: 'cast', cast: 'cast', hurt: 'hurt', death: 'death' } },
  maiden: { scale: 1.2, anims: { idle: 'idle', summon: 'win', attack: 'cast', cast: 'cast', hurt: 'hurt', death: 'death' } },
  fuzzling: { scale: 1.35, anims: { idle: 'idle', summon: 'happy', attack: 'attack', cast: 'defend', hurt: 'hurt', death: 'death' } },
  dark_mage: { scale: 1.25, anims: { idle: 'idle', attack: 'attack', cast: 'cast', hurt: 'hurt', death: 'death' } },
  yugi: { scale: 2.15, anims: { idle: 'idle', attack: 'attack', cast: 'cast', hurt: 'hurt', death: 'death' } },
  kiba: { scale: 1.5, anims: { idle: 'idle', attack: 'attack', cast: 'cast', hurt: 'hurt', death: 'death' } },
};

/** True when a strip set (e.g. 'dark_mage') was bundled in this build. */
export const hasSet = (set: string) => !!STRIPS[`${set}_idle`];
/** Original procedural stand-in for each strip set (used by builds without the placeholder strips). */
export const SET_FALLBACK: Record<string, string> = { dark_mage: 'summoner', white_dragon: 'wyrm', azure_eyes: 'wyrm', ultimate_dragon: 'wyrm', fuzzling: 'familiar', hex_apprentice: 'apprentice', magician_girl: 'apprentice', maiden: 'apprentice', yugi: 'summoner', kiba: 'apprentice' };

/** Texture key with original-art fallbacks for builds without the placeholder strips. */
const FALLBACK: Record<string, string> = {
  dark_mage_idle: 'cr_summoner', white_dragon_idle: 'cr_wyrm', azure_eyes_idle: 'cr_wyrm', ultimate_dragon_idle: 'cr_wyrm', fuzzling_idle: 'cr_familiar', hex_apprentice_idle: 'cr_apprentice', magician_girl_idle: 'cr_apprentice', maiden_idle: 'cr_apprentice', hex_apprentice_burst: 'fx_bolt',
  dark_mage_summon_circle: 'fx_circle', dark_mage_projectile: 'fx_bolt', white_dragon_projectile: 'fx_bolt',
};
export const tex = (scene: Phaser.Scene, key: string) => (scene.textures.exists(key) ? key : FALLBACK[key] ?? key);

/** Character-select portraits keyed by art set (only in builds that bundle them). */
export const PORTRAITS: Record<string, string> = Object.fromEntries(
  Object.entries(portraits).map(([p, url]) => [p.split('/').pop()!.replace(/\.(jpg|png)$/, ''), url]));

export function preloadStrips(scene: Phaser.Scene) {
  for (const [key, url] of Object.entries(PORTRAITS)) scene.load.image('portrait_' + key, url);
  for (const [key, { url, meta }] of Object.entries(STRIPS))
    scene.load.spritesheet(key, url, { frameWidth: meta.cellWidth, frameHeight: meta.cellHeight });
}

export function createAnims(scene: Phaser.Scene) {
  for (const [key, { meta }] of Object.entries(STRIPS)) {
    if (meta.kind !== 'body' || scene.anims.exists(key)) continue;
    const isLoop = meta.action === 'idle';
    const posed = meta.frames > 1 && (meta.action === 'attack' || meta.action === 'cast' || meta.action === 'happy' || meta.action === 'defend' || meta.action === 'land');
    // Phaser advances these from the frame clock's delta, so a dip in frame rate does not skip ahead.
    // A stance reel can sit below 4 fps. One-frame holds and attacks still play quickly.
    const frameRate = meta.frames === 1 ? Math.max(4, meta.fps) : posed ? Math.max(12, meta.fps) : isLoop ? Math.max(1, meta.fps) : Math.max(meta.fps, 8);
    scene.anims.create({
      key, frames: scene.anims.generateFrameNumbers(key, { start: 0, end: meta.frames - 1 }),
      frameRate, repeat: isLoop ? -1 : 0,
      // Single-frame poses (hurt, charge) need to be held long enough to read.
      ...(meta.frames === 1 ? { duration: 260 } : {}),
    });
  }
}

export const stripOrigin = (key: string): [number, number] => {
  const m = STRIPS[key]?.meta;
  return m ? [m.pivot[0], 1 - m.pivot[1]] : [0.5, 1];
};

// ---------------------------------------------------------------- procedural creatures (original designs)

type Draw = (g: Phaser.GameObjects.Graphics) => void;
interface Creature { w: number; h: number; draw: Draw }

const eye = (g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, color = 0xffffff, pupil = 0x111111) => {
  g.fillStyle(color, 1).fillCircle(x, y, r);
  g.fillStyle(pupil, 1).fillCircle(x + r * 0.25, y, r * 0.5);
};

export const CREATURES: Record<string, Creature> = {
  sheep: { w: 110, h: 90, draw: (g) => {
    g.fillStyle(0x2b2433, 1).fillRect(28, 62, 8, 26).fillRect(48, 64, 8, 24).fillRect(66, 64, 8, 24).fillRect(82, 62, 8, 26);
    g.fillStyle(0xf3efe6, 1);
    for (const [x, y, r] of [[34, 44, 18], [54, 36, 20], [74, 42, 19], [44, 58, 17], [66, 58, 18], [86, 52, 14]]) g.fillCircle(x, y, r);
    g.fillStyle(0x2b2433, 1).fillEllipse(18, 46, 26, 30);
    g.fillStyle(0xf3efe6, 1).fillCircle(20, 30, 8);
    eye(g, 13, 44, 3, 0xffffff, 0x111111);
  } },
  wisp: { w: 90, h: 100, draw: (g) => {
    g.fillStyle(0x58e6ff, 0.18).fillCircle(45, 50, 42);
    g.fillStyle(0x58e6ff, 0.35).fillCircle(45, 50, 32);
    g.fillStyle(0xbaf6ff, 1).fillCircle(45, 50, 22);
    g.fillStyle(0xbaf6ff, 1).fillTriangle(30, 62, 60, 62, 45, 96);
    eye(g, 38, 48, 5, 0x0b3d4a, 0x0b3d4a); eye(g, 54, 48, 5, 0x0b3d4a, 0x0b3d4a);
    g.fillStyle(0xffffff, 1).fillCircle(12, 22, 3).fillCircle(80, 30, 3).fillCircle(74, 82, 2);
  } },
  sentinel: { w: 96, h: 140, draw: (g) => {
    g.fillStyle(0x5b6270, 1).fillRoundedRect(18, 20, 60, 116, 10);
    g.fillStyle(0x707888, 1).fillRoundedRect(8, 8, 80, 28, 8).fillRoundedRect(10, 112, 76, 26, 6);
    g.lineStyle(4, 0x3ff5c8, 1).strokeCircle(48, 70, 16);
    g.lineBetween(48, 46, 48, 94).lineBetween(28, 70, 68, 70);
    g.fillStyle(0x3ff5c8, 1).fillRect(34, 20, 8, 8).fillRect(54, 20, 8, 8);
  } },
  drake: { w: 140, h: 110, draw: (g) => {
    g.fillStyle(0xc2410c, 1).fillTriangle(40, 50, 90, 50, 70, 4);              // wing
    g.fillStyle(0xf97316, 1).fillEllipse(70, 70, 80, 40);                       // body
    g.fillTriangle(30, 70, 40, 60, 0, 92);                                       // tail
    g.fillCircle(112, 52, 20);                                                   // head
    g.fillStyle(0xfdba74, 1).fillTriangle(126, 52, 140, 58, 124, 62);            // snout
    g.fillStyle(0x7c2d12, 1).fillRect(52, 84, 10, 24).fillRect(84, 84, 10, 24);  // legs
    eye(g, 116, 46, 5, 0xfff7ae);
  } },
  familiar: { w: 130, h: 90, draw: (g) => {
    for (const [x, c] of [[38, 0x8b5cf6], [92, 0xa78bfa]] as [number, number][]) {
      g.fillStyle(c, 1).fillEllipse(x, 56, 58, 62);
      g.fillTriangle(x - 22, 34, x - 10, 30, x - 20, 8).fillTriangle(x + 22, 34, x + 10, 30, x + 20, 8);
      eye(g, x - 10, 52, 7); eye(g, x + 10, 52, 7);
    }
  } },
  imp: { w: 100, h: 110, draw: (g) => {
    g.fillStyle(0xb91c1c, 1).fillEllipse(50, 66, 70, 76);
    g.fillStyle(0x7f1d1d, 1).fillTriangle(24, 36, 34, 30, 16, 4).fillTriangle(76, 36, 66, 30, 84, 4);
    g.fillStyle(0xfacc15, 1).fillCircle(38, 58, 7).fillCircle(62, 58, 7);
    g.fillStyle(0x111111, 1).fillRect(36, 54, 4, 8).fillRect(60, 54, 4, 8);
    g.fillStyle(0xfde68a, 1).fillTriangle(40, 80, 60, 80, 50, 90);
    g.fillStyle(0x7f1d1d, 1).fillRect(32, 100, 10, 10).fillRect(58, 100, 10, 10);
  } },
  hound: { w: 160, h: 110, draw: (g) => {
    g.fillStyle(0x44403c, 1).fillEllipse(80, 58, 110, 46);
    g.fillRect(36, 70, 12, 38).fillRect(64, 70, 12, 38).fillRect(96, 70, 12, 38).fillRect(118, 70, 12, 38);
    g.fillCircle(30, 46, 26);
    g.fillTriangle(16, 30, 28, 24, 18, 2);
    g.fillStyle(0xf97316, 1).fillCircle(22, 42, 5);
    g.fillStyle(0xfb923c, 0.9).fillTriangle(110, 40, 150, 20, 140, 50).fillTriangle(90, 36, 120, 8, 116, 40);
    g.fillStyle(0xfde047, 1).fillCircle(130, 26, 3).fillCircle(104, 22, 2);
  } },
  archer: { w: 120, h: 140, draw: (g) => {
    g.fillStyle(0x334155, 1).fillTriangle(60, 4, 16, 120, 104, 120);
    g.fillStyle(0x1e293b, 1).fillEllipse(60, 44, 40, 44);
    g.fillStyle(0x93c5fd, 1).fillCircle(52, 46, 4).fillCircle(68, 46, 4);
    g.lineStyle(4, 0xcbd5e1, 1).beginPath().arc(26, 74, 36, Phaser.Math.DegToRad(110), Phaser.Math.DegToRad(250)).strokePath();
    g.lineStyle(1, 0xe2e8f0, 1).lineBetween(14, 40, 14, 108);
    g.fillStyle(0x94a3b8, 0.5).fillEllipse(60, 132, 70, 12);
  } },
  knight: { w: 130, h: 170, draw: (g) => {
    g.fillStyle(0x1f2937, 1).fillRoundedRect(30, 50, 70, 90, 12);
    g.fillStyle(0x374151, 1).fillRoundedRect(36, 6, 58, 54, 14);
    g.fillStyle(0xef4444, 1).fillRect(44, 28, 42, 6);
    g.fillStyle(0x4b5563, 1).fillRoundedRect(16, 54, 26, 30, 8).fillRoundedRect(88, 54, 26, 30, 8);
    g.fillStyle(0x111827, 1).fillRect(38, 138, 18, 30).fillRect(74, 138, 18, 30);
    g.fillStyle(0x9ca3af, 1).fillRect(10, 30, 8, 110);
    g.fillStyle(0x6b7280, 1).fillRect(0, 84, 28, 8);
  } },
  summoner: { w: 120, h: 160, draw: (g) => {
    g.fillStyle(0x134e4a, 1).fillTriangle(60, 30, 18, 156, 102, 156);                 // cloak
    g.fillStyle(0x0f766e, 1).fillTriangle(60, 44, 34, 156, 86, 156);
    g.fillStyle(0x042f2e, 1).fillEllipse(60, 38, 40, 46);                             // hood
    g.fillStyle(0xfef3c7, 1).fillCircle(52, 40, 3).fillCircle(66, 40, 3);              // eyes
    g.fillStyle(0xd97706, 1).fillRect(96, 24, 5, 132);                                 // staff
    g.fillStyle(0xfde68a, 0.35).fillCircle(98, 20, 16);
    g.fillStyle(0xfbbf24, 1).fillCircle(98, 20, 8);                                    // lantern
    g.lineStyle(3, 0xfbbf24, 1).strokeRect(26, 110, 68, 4);                            // sash
  } },
  apprentice: { w: 110, h: 150, draw: (g) => {
    g.fillStyle(0xbe185d, 1).fillTriangle(55, 50, 22, 146, 88, 146);                   // dress
    g.fillStyle(0xfcd34d, 1).fillEllipse(55, 58, 34, 36);                              // face/hair
    g.fillStyle(0x1e3a8a, 1).fillTriangle(55, 0, 28, 46, 82, 46).fillEllipse(55, 46, 70, 12); // hat
    g.fillStyle(0x0f172a, 1).fillCircle(48, 60, 3).fillCircle(62, 60, 3);
    g.fillStyle(0xfbbf24, 1).fillRect(90, 50, 4, 96);                                  // wand
    g.fillStyle(0xf472b6, 1).fillCircle(92, 46, 9);
  } },
  wyrm: { w: 220, h: 150, draw: (g) => {
    g.fillStyle(0xe7d7a6, 1);
    g.fillTriangle(70, 60, 130, 60, 60, 0).fillTriangle(100, 60, 150, 60, 150, 8);     // wings
    g.fillStyle(0xf5ecd0, 1).fillEllipse(110, 92, 120, 50);                            // body
    g.fillTriangle(56, 92, 70, 80, 0, 130);                                            // tail
    g.fillStyle(0xf5ecd0, 1).fillEllipse(176, 62, 52, 30);                             // head
    g.fillTriangle(196, 52, 220, 62, 196, 72);
    g.fillStyle(0xb45309, 1).fillTriangle(160, 48, 172, 50, 150, 30);                  // horn
    g.fillStyle(0x0ea5e9, 1).fillCircle(182, 58, 4);                                   // eye
    g.fillStyle(0xc9b98a, 1).fillRect(84, 108, 12, 34).fillRect(124, 108, 12, 34);
  } },
  tyrant: { w: 260, h: 230, draw: (g) => {
    g.fillStyle(0x1e1b4b, 1);
    for (const [x, y, r] of [[130, 120, 80], [70, 130, 52], [190, 130, 52], [100, 80, 46], [160, 80, 46], [130, 170, 60]] as [number, number, number][]) g.fillCircle(x, y, r);
    g.fillStyle(0x312e81, 1).fillCircle(130, 110, 52);
    g.fillStyle(0xfacc15, 1).fillTriangle(96, 98, 120, 104, 98, 112).fillTriangle(164, 98, 140, 104, 162, 112);
    g.fillStyle(0xfde047, 1).fillTriangle(80, 50, 96, 54, 84, 6).fillTriangle(116, 40, 136, 40, 128, 0).fillTriangle(160, 52, 176, 48, 178, 4);
    g.lineStyle(4, 0xfde047, 1).strokePoints(<Phaser.Math.Vector2[]><unknown>[{ x: 40, y: 190 }, { x: 58, y: 166 }, { x: 50, y: 166 }, { x: 70, y: 140 }], false);
    g.strokePoints(<Phaser.Math.Vector2[]><unknown>[{ x: 220, y: 190 }, { x: 204, y: 168 }, { x: 212, y: 168 }, { x: 192, y: 142 }], false);
    g.fillStyle(0x0f0d2e, 1).fillEllipse(130, 140, 50, 16);
  } },
};

/**
 * A soft dark-violet shadow is baked behind Yugi and Kaiba. Making it solid, then outlining it,
 * reads as a box. The shadow is one flat color. Hair, coat, and effects are not.
 */
function isBackdropPixel(r: number, g: number, b: number, a: number) {
  if (a === 0 || a >= 245) return false;
  const dr = r - 47, dg = g - 33, db = b - 56;
  return dr * dr + dg * dg + db * db <= 28 * 28;
}

/**
 * Crop one spritesheet to the pixels that actually belong to the character.
 * The baked plate is cleared. Remaining pixels are copied solid, not resampled,
 * then a 1px black outline is added outside the silhouette so it reads on a painting.
 * Sheets that already carry their own contour pass addOutline false, or that extra pixel
 * reads as a second black border. The pivot stays on the same point, so the feet do not move.
 */
function trimSheet(scene: Phaser.Scene, key: string, meta: StripMeta, addOutline: boolean) {
  const image = scene.textures.get(key).getSourceImage() as CanvasImageSource & { width: number; height: number };
  const sw = image.width, sh = image.height;
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = sw;
  srcCanvas.height = sh;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true })!;
  srcCtx.imageSmoothingEnabled = false;
  srcCtx.drawImage(image, 0, 0);
  const px = srcCtx.getImageData(0, 0, sw, sh).data;
  const cellW = meta.cellWidth, cellH = meta.cellHeight, frames = meta.frames;
  const keepAt = (f: number, x: number, y: number) => {
    if (x < 0 || y < 0 || x >= cellW || y >= cellH) return false;
    const i = ((y * sw) + f * cellW + x) * 4;
    const a = px[i + 3];
    return a !== 0 && !isBackdropPixel(px[i], px[i + 1], px[i + 2], a);
  };
  /** Empty pixel touching the character, including diagonally, stays inside its own frame. */
  const outlineAt = (f: number, x: number, y: number) => {
    if (keepAt(f, x, y)) return false;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx !== 0 || dy !== 0) && keepAt(f, x + dx, y + dy)) return true;
      }
    }
    return false;
  };
  let minX = cellW, minY = cellH, maxX = -1, maxY = -1;
  for (let f = 0; f < frames; f++) {
    for (let y = 0; y < cellH; y++) {
      for (let x = 0; x < cellW; x++) {
        if (!keepAt(f, x, y) && !(addOutline && outlineAt(f, x, y))) continue;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return;
  const newW = maxX - minX + 1, newH = maxY - minY + 1;
  const originX = meta.pivot[0] * cellW - minX;
  const originY = (1 - meta.pivot[1]) * cellH - minY;
  const out = document.createElement('canvas');
  out.width = newW * frames;
  out.height = newH;
  const outCtx = out.getContext('2d')!;
  outCtx.imageSmoothingEnabled = false;
  const sheet = outCtx.createImageData(out.width, out.height);
  const dst = sheet.data;
  for (let f = 0; f < frames; f++) {
    for (let y = 0; y < newH; y++) {
      for (let x = 0; x < newW; x++) {
        const sx = minX + x, sy = minY + y;
        const di = (y * out.width + f * newW + x) * 4;
        if (keepAt(f, sx, sy)) {
          const si = ((sy * sw) + f * cellW + sx) * 4;
          dst[di] = px[si];
          dst[di + 1] = px[si + 1];
          dst[di + 2] = px[si + 2];
          dst[di + 3] = 255;
        } else if (addOutline && outlineAt(f, sx, sy)) {
          dst[di + 3] = 255;
        }
      }
    }
  }
  outCtx.putImageData(sheet, 0, 0);
  scene.textures.remove(key);
  scene.textures.addSpriteSheet(key, out, { frameWidth: newW, frameHeight: newH });
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
  meta.cellWidth = newW;
  meta.cellHeight = newH;
  meta.pivot = [originX / newW, 1 - originY / newH];
}

/** Tight, unsmoothed frames for a character. Other sets are left on their authored sheets. */
export function trimSpriteSet(scene: Phaser.Scene, set: string, addOutline = true) {
  for (const [key, entry] of Object.entries(STRIPS)) {
    if (!key.startsWith(`${set}_`) || entry.meta.kind !== 'body' || !scene.textures.exists(key)) continue;
    trimSheet(scene, key, entry.meta, addOutline);
  }
}

export function generateCreatureTextures(scene: Phaser.Scene) {
  for (const [key, c] of Object.entries(CREATURES)) {
    const tex = 'cr_' + key;
    if (scene.textures.exists(tex)) continue;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    c.draw(g);
    g.generateTexture(tex, c.w, c.h);
    g.destroy();
  }
  // small UI / fx textures
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  if (!scene.textures.exists('fx_circle')) {
    g.lineStyle(4, 0xa78bfa, 1).strokeEllipse(150, 50, 290, 90).lineStyle(2, 0xc4b5fd, 0.8).strokeEllipse(150, 50, 230, 66);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.fillStyle(0xddd6fe, 1).fillCircle(150 + Math.cos(a) * 130, 50 + Math.sin(a) * 40, 4); }
    g.generateTexture('fx_circle', 300, 100); g.clear();
    g.fillStyle(0xc4b5fd, 0.35).fillEllipse(40, 20, 80, 34).fillStyle(0xede9fe, 1).fillEllipse(50, 20, 40, 18);
    g.generateTexture('fx_bolt', 80, 40); g.clear();
  }
  g.fillStyle(0xffffff, 1).fillCircle(8, 8, 8); g.generateTexture('dot', 16, 16); g.clear();
  g.fillStyle(0xffffff, 1).fillRect(0, 0, 4, 4); g.generateTexture('px', 4, 4); g.destroy();
}
