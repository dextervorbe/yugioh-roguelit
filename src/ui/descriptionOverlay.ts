import type { CharacterDescription } from '../core/defs';

export interface DescriptionSlot {
  id: string;
  description: CharacterDescription;
  rect: { left: number; top: number; width: number; height: number };
  /** 1 when this duelist is hovered or nothing is. Lower when another card is hovered. */
  alpha?: number;
}

type Listener = (slots: DescriptionSlot[]) => void;
let listener: Listener | null = null;
let current: DescriptionSlot[] = [];

export function setDescriptionSlots(slots: DescriptionSlot[]) {
  current = slots;
  listener?.(slots);
}

export function subscribeDescriptions(fn: Listener) {
  listener = fn;
  fn(current);
  return () => { if (listener === fn) listener = null; };
}
