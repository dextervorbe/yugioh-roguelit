import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import * as Phaser from 'phaser';
import { CharacterDescriptionLayer } from './ui/CharacterDescription';
import { Boot } from './scenes/Boot';
import { Title } from './scenes/Title';
import { MapScene } from './scenes/Map';
import { CombatScene } from './scenes/Combat';
import { Deck, EventScene, GameOver, Rest, Reward, Shop } from './scenes/Screens';
import { Menu } from './scenes/Menu';
import { Select } from './scenes/Select';
import { frameScene, refreshTextQuality, syncGameToWindow, W, H } from './ui';
import './styles/title-screen.css';
import './styles/select-screen.css';
import './styles/mobile.css';

/** On phones, starting play goes fullscreen and holds landscape where the browser allows it (not iPhone Safari). */
function goFullscreenOnTouch() {
  if (!matchMedia('(pointer: coarse)').matches) return;
  const root = document.documentElement;
  if (document.fullscreenElement || !root.requestFullscreen) return;
  root.requestFullscreen({ navigationUI: 'hide' })
    .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
    .catch(() => { /* Declined or unsupported. The rotate hint covers it. */ });
}
for (const id of ['new-run', 'continue', 'duel-yugi']) document.getElementById(id)?.addEventListener('click', goFullscreenOnTouch);

const descriptions = document.getElementById('descriptions');
if (descriptions) createRoot(descriptions).render(createElement(CharacterDescriptionLayer));

async function fontsReady() {
  try {
    await Promise.race([
      (async () => {
        await document.fonts.ready;
        await document.fonts.load('700 32px "Roboto Condensed"');
        await document.fonts.load('600 16px "Roboto Condensed"');
        await document.fonts.load('600 18px "Source Sans 3"');
        await document.fonts.load('700 24px "Fira Sans"');
        await document.fonts.load('700 16px "Fira Sans"');
        await document.fonts.load('800 20px "Roboto Slab"');
        await document.fonts.load('600 15px "Cinzel"');
        await document.fonts.load('700 16px "Cinzel"');
        await document.fonts.load('900 28px "Cinzel"');
        await document.fonts.load('500 16px "Roboto Condensed"');
      })(),
      new Promise((resolve) => window.setTimeout(resolve, 2500)),
    ]);
  } catch { /* The font stacks fall back to Segoe UI and Trebuchet. */ }
}

void fontsReady().then(() => {
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: W,
  height: H,
  backgroundColor: '#0d0b1a',
  // Sprites stay nearest-neighbor. Text is rasterized smoothly on top of that, in txt().
  render: { antialias: true, pixelArt: false, roundPixels: true },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, autoRound: true },
  scene: [Boot, Title, Select, MapScene, CombatScene, Reward, Rest, Shop, EventScene, Deck, GameOver, Menu],
  callbacks: {
    postBoot: (g) => {
      g.textures.on(Phaser.Textures.Events.ADD, (_key: string, texture: Phaser.Textures.Texture) => {
        texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      });
      let fitting = false;
      const fit = () => {
        if (fitting) return;
        fitting = true;
        try {
          syncGameToWindow(g);
          for (const scene of g.scene.getScenes(true)) frameScene(scene);
          refreshTextQuality(g);
        } finally {
          fitting = false;
        }
      };
      for (const scene of g.scene.scenes) scene.events.on(Phaser.Scenes.Events.CREATE, fit);
      g.scale.on(Phaser.Scale.Events.RESIZE, fit);
      fit();
    },
  },
});
(window as unknown as { __game: Phaser.Game }).__game = game;
});
// Debug handles for automated browser checks (harmless in production).
import { G, route } from './state';
(window as unknown as Record<string, unknown>).__G = G;
(window as unknown as Record<string, unknown>).__route = route;
