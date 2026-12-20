import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so the build also works from a subfolder such as GitHub Pages' /yugioh-roguelit/.
  base: './',
  server: { port: 5173, strictPort: true },
});
