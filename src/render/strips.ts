// Placeholder sprite strips repacked from the owner's concept sheets (private use only).
export const pngs = import.meta.glob('../assets/strips/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export const metas = import.meta.glob('../assets/strips/*.strip.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const portraitJpg = import.meta.glob('../assets/portraits/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const portraitPng = import.meta.glob('../assets/portraits/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export const portraits: Record<string, string> = { ...portraitJpg, ...portraitPng };
