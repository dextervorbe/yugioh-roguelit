import { Combat } from './combat';
import { Content } from './content';
import { EnemyTier, Rarity } from './defs';
import { ActMap, generateMap, startNodes } from './map';
import { Rng, RngState } from './rng';

export type RunPhase = 'map' | 'combat' | 'reward' | 'rest' | 'shop' | 'event' | 'victory' | 'defeat';

export interface ShopItem { cardId: string; price: number; sold: boolean }

/** Chance each offered card is a shared generic instead of one of the duelist's own. */
const REWARD_GENERIC_CHANCE = 0.15;
const SHOP_GENERIC_CHANCE = 0.6;
const EVENT_GENERIC_CHANCE = 0.75;

export interface RunState {
  seed: number; characterId: string; look?: string; hp: number; maxHp: number; gold: number; deck: string[]; map: ActMap;
  current: number;
  /** Map nodes entered so far, in order. */
  path?: number[];
  phase: RunPhase; combatsWon: number; rewardChoices: string[]; rewardGold: number;
  shop: ShopItem[]; removePrice: number; eventText: string;
  rewardRng: RngState; eventRng: RngState;
}

/**
 * Run flow: map navigation, combats, rewards, rest, shop, events. Separate RNG streams keep the map and
 * the encounters fixed by the seed, whatever cards the player takes.
 */
export class Run {
  combat: Combat | null = null;
  /** A one-off duel. Leaving it does not write or delete the saved run. */
  exhibition = false;
  private rewardRng: Rng;
  private eventRng: Rng;

  constructor(readonly content: Content, readonly s: RunState) {
    this.rewardRng = new Rng(s.rewardRng);
    this.eventRng = new Rng(s.eventRng);
  }

  static create(content: Content, seed: number, characterId = 'yugi', look?: string): Run {
    const ch = content.character(characterId);
    const s: RunState = {
      seed, characterId: ch.id, look: ch.looks?.find((l) => l.id === look)?.id ?? ch.looks?.[0]?.id, hp: ch.maxHp, maxHp: ch.maxHp, gold: 99, deck: [...ch.starterDeck], map: generateMap(Rng.derive(seed, 1)),
      current: -1, path: [], phase: 'map', combatsWon: 0, rewardChoices: [], rewardGold: 0, shop: [], removePrice: 75, eventText: '',
      rewardRng: Rng.derive(seed, 2).s, eventRng: Rng.derive(seed, 3).s,
    };
    return new Run(content, s);
  }

  reachable(): number[] {
    if (this.s.phase !== 'map') return [];
    return this.s.current < 0 ? startNodes(this.s.map) : this.s.map.nodes[this.s.current].next;
  }

  enter(i: number): boolean {
    if (!this.reachable().includes(i)) return false;
    const s = this.s;
    s.current = i;
    (s.path ??= []).push(i);
    const n = s.map.nodes[i];
    switch (n.type) {
      case 'duel': this.startCombat(i, 'normal'); break;
      case 'elite': this.startCombat(i, 'elite'); break;
      case 'boss': this.startCombat(i, 'boss'); break;
      case 'rest': s.phase = 'rest'; break;
      case 'treasure': s.rewardGold = 50 + this.rewardRng.range(0, 26); s.gold += s.rewardGold; this.offerCards('uncommon'); break;
      case 'shop': this.openShop(); break;
      case 'event': this.rollEvent(); break;
    }
    this.sync();
    return true;
  }

  private startCombat(nodeIndex: number, tier: EnemyTier) {
    const s = this.s; const n = s.map.nodes[nodeIndex];
    const rng = Rng.derive(s.seed, 1000 + n.row * 31 + n.col);
    const pool = this.content.encounters.filter((e) => e.tier === tier && e.minFloor <= n.row);
    const enc = rng.pick(pool);
    n.encounterId = enc.id;
    const energy = this.content.character(s.characterId).energy ?? 3;
    this.combat = Combat.start(this.content, s.deck, enc.enemies, s.hp, s.maxHp, Rng.derive(s.seed, 5000 + s.combatsWon), energy);
    s.phase = 'combat';
  }

  /** Call after every combat command. */
  afterCombat() {
    const c = this.combat; const s = this.s;
    if (!c) return;
    s.hp = c.s.hp;
    if (c.s.phase === 'lost') { s.phase = 'defeat'; this.combat = null; }
    else if (c.s.phase === 'won') {
      s.combatsWon++;
      const type = s.map.nodes[s.current].type;
      this.combat = null;
      if (type === 'boss') { s.phase = 'victory'; return; }
      s.rewardGold = type === 'elite' ? this.rewardRng.range(25, 36) : this.rewardRng.range(10, 21);
      s.gold += s.rewardGold;
      this.offerCards(type === 'elite' ? 'uncommon' : 'common');
    }
    this.sync();
  }

  private rollRarity(floor: Rarity): Rarity {
    const order: Rarity[] = ['common', 'uncommon', 'rare'];
    const roll = this.rewardRng.range(0, 100);
    const r: Rarity = roll < 10 ? 'rare' : roll < 40 ? 'uncommon' : 'common';
    return order.indexOf(r) < order.indexOf(floor) ? floor : r;
  }

  /**
   * n different cards. Each slot rolls a rarity, then is generic with the given chance and a class card otherwise.
   * A class slot with nothing left at its rarity takes another of the duelist's cards before a generic. A generic slot does the reverse.
   */
  private distinctCards(n: number, floor: Rarity, genericChance: number): string[] {
    const taken = new Set<string>();
    const ch = this.s.characterId;
    for (let i = 0; i < n; i++) {
      const r = this.rollRarity(floor);
      const generic = this.rewardRng.range(0, 100) < genericChance * 100;
      const tries = generic
        ? [this.content.genericPool(r), this.content.classPool(ch, r), this.content.genericPool(), this.content.classPool(ch)]
        : [this.content.classPool(ch, r), this.content.classPool(ch), this.content.genericPool(r), this.content.genericPool()];
      const pool = tries.map((p) => p.filter((c) => !taken.has(c.id))).find((p) => p.length);
      if (!pool) break;
      taken.add(this.rewardRng.pick(pool).id);
    }
    return [...taken];
  }

  /** Normal card rewards are mostly the duelist's own cards. */
  private offerCards(floor: Rarity) { this.s.rewardChoices = this.distinctCards(3, floor, REWARD_GENERIC_CHANCE); this.s.phase = 'reward'; }

  chooseReward(i: number) {
    const s = this.s;
    if (s.phase !== 'reward') return;
    if (i >= 0 && i < s.rewardChoices.length) s.deck.push(s.rewardChoices[i]);
    s.rewardChoices = []; s.rewardGold = 0; s.phase = 'map';
    this.sync();
  }

  rest() { const s = this.s; if (s.phase !== 'rest') return; this.heal(Math.ceil(s.maxHp * 0.3)); s.phase = 'map'; }
  purge(deckIndex: number) {
    const s = this.s;
    if (s.phase !== 'rest' || deckIndex < 0 || deckIndex >= s.deck.length) return;
    s.deck.splice(deckIndex, 1); s.phase = 'map';
  }

  // ---- shop
  private openShop() {
    const price: Record<Rarity, number> = { starter: 30, common: 45, uncommon: 70, rare: 120 };
    this.s.shop = this.distinctCards(5, 'common', SHOP_GENERIC_CHANCE).map((id) => {
      const base = price[this.content.card(id).rarity];
      return { cardId: id, price: base + this.rewardRng.range(-5, 6), sold: false };
    });
    this.s.phase = 'shop';
  }
  buy(i: number): boolean {
    const s = this.s; const it = s.shop[i];
    if (s.phase !== 'shop' || !it || it.sold || s.gold < it.price) return false;
    s.gold -= it.price; it.sold = true; s.deck.push(it.cardId); this.sync();
    return true;
  }
  shopRemove(deckIndex: number): boolean {
    const s = this.s;
    if (s.phase !== 'shop' || s.gold < s.removePrice || deckIndex < 0 || deckIndex >= s.deck.length) return false;
    s.gold -= s.removePrice; s.removePrice += 25; s.deck.splice(deckIndex, 1);
    return true;
  }
  leaveShop() { if (this.s.phase === 'shop') this.s.phase = 'map'; }

  // ---- events (small, self-contained choices)
  private rollEvent() {
    const s = this.s;
    const roll = this.eventRng.range(0, 3);
    if (roll === 0) { s.gold += 30; s.eventText = 'A broken shrine still holds a few coins. You gain 30 gold.'; }
    else if (roll === 1) { this.heal(12); s.eventText = 'A quiet spring restores you. Heal 12.'; }
    else {
      const id = this.distinctCards(1, 'uncommon', EVENT_GENERIC_CHANCE)[0];
      s.deck.push(id); s.hp = Math.max(1, s.hp - 6);
      s.eventText = `A sealed grimoire burns your hands (lose 6 HP) but teaches you ${this.content.card(id).name}.`;
    }
    s.phase = 'event';
    this.sync();
  }
  leaveEvent() { if (this.s.phase === 'event') this.s.phase = 'map'; }

  private heal(n: number) { this.s.hp = Math.min(this.s.maxHp, this.s.hp + n); }
  private sync() { this.s.rewardRng = this.rewardRng.s; this.s.eventRng = this.eventRng.s; }

  // ---- save / load (localStorage-friendly JSON)
  serialize(): string { this.sync(); return JSON.stringify(this.s); }
  static load(content: Content, json: string): Run {
    const s = JSON.parse(json) as RunState;
    s.characterId ??= 'yugi';
    s.path ??= s.current >= 0 ? [s.current] : [];
    if (s.characterId === 'magus' || s.characterId === 'apprentice') s.characterId = 'yugi';
    if (s.characterId === 'wyrm') s.characterId = 'kiba';
    s.deck = s.deck.filter((id) => content.cards.has(id));
    s.rewardChoices = (s.rewardChoices ?? []).filter((id) => content.cards.has(id));
    s.shop = (s.shop ?? []).filter((it) => content.cards.has(it.cardId));
    return new Run(content, s);
  }
}

/** Sprite set for the run's character, honouring its chosen look. */
export function characterArt(content: Content, s: RunState): string {
  const ch = content.character(s.characterId);
  return ch.looks?.find((l) => l.id === s.look)?.art ?? ch.art;
}

/** Display name for the run's character, honouring its chosen look. */
export function characterName(content: Content, s: RunState): string {
  const ch = content.character(s.characterId);
  return ch.looks?.find((l) => l.id === s.look)?.name ?? ch.name;
}
