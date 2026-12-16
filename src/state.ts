import * as Phaser from 'phaser';
import { Content, defaultContent } from './core/content';
import { Run } from './core/run';

const SAVE_KEY = 'arcane-ascent-save-v1';

/** Global game session shared by scenes. */
export const G = {
  content: defaultContent() as Content,
  run: null as Run | null,
};

export function newRun(seed?: number, characterId?: string, look?: string) {
  const s = seed ?? (Math.floor(Math.random() * 0xffffffff) >>> 0);
  G.run = Run.create(G.content, s, characterId ?? G.run?.s.characterId ?? 'yugi', look ?? G.run?.s.look);
  save();
}

export function hasSave(): boolean { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } }

export function save() {
  const r = G.run;
  try {
    if (!r || r.s.phase === 'victory' || r.s.phase === 'defeat') { localStorage.removeItem(SAVE_KEY); return; }
    if (r.s.phase === 'combat') return; // combats are not saved mid-fight; continuing restarts from the map node choice
    localStorage.setItem(SAVE_KEY, r.serialize());
  } catch { /* private mode etc. */ }
}

/** Deletes the saved run (used by "Abandon run"). */
export function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ } G.run = null; }

export function loadSave(): boolean {
  try {
    const json = localStorage.getItem(SAVE_KEY);
    if (!json) return false;
    G.run = Run.load(G.content, json);
    return true;
  } catch { return false; }
}

/** Sends the game to the scene that matches the run's phase. */
export function route(from: Phaser.Scene) {
  const r = G.run!;
  save();
  const target = ({ map: 'Map', combat: 'Combat', reward: 'Reward', rest: 'Rest', shop: 'Shop', event: 'Event', victory: 'GameOver', defeat: 'GameOver' } as const)[r.s.phase];
  from.scene.start(target);
}

/** Combat playback speed (1 = original pace). Lower is slower. Remembered in the browser. */
export const SPEEDS = [{ label: 'Slow', value: 0.45 }, { label: 'Normal', value: 0.65 }, { label: 'Fast', value: 1 }];
export function getSpeedIndex(): number {
  try { const v = Number(localStorage.getItem('arcane-ascent-speed')); return Number.isInteger(v) && v >= 0 && v < SPEEDS.length ? v : 1; } catch { return 1; }
}
export function setSpeedIndex(i: number) { try { localStorage.setItem('arcane-ascent-speed', String(i)); } catch { /* ignore */ } }
