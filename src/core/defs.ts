/** Powers stay in effect for the rest of the combat and leave the deck once played. */
export type CardType = 'summon' | 'mage' | 'spell' | 'trap' | 'power';
export type Rarity = 'starter' | 'common' | 'uncommon' | 'rare';

/** Bit flags, combine with |. */
export const KW = {
  None: 0,
  Flying: 1 << 0, // only Flying, Ranged, Dragon, or Mage units can hit Flying enemies
  Ranged: 1 << 1, // unit can hit Flying enemies
  Pierce: 1 << 2, // kill overflow carries to the next enemy
  Guard: 1 << 3,  // intercepts single-target enemy attacks
  Echo: 1 << 4,   // attacks twice per turn
  Dragon: 1 << 5, // type. Reaches Flying enemies.
  Mage: 1 << 6,   // type. Reaches Flying enemies.
} as const;
export const KW_NAMES: [number, string][] = [
  [KW.Flying, 'Flying'], [KW.Ranged, 'Ranged'], [KW.Pierce, 'Pierce'], [KW.Guard, 'Guard'], [KW.Echo, 'Echo'], [KW.Dragon, 'Dragon'], [KW.Mage, 'Mage'],
];
export const kwList = (k: number) => KW_NAMES.filter(([f]) => (k & f) !== 0).map(([, n]) => n);

export type EffectKind =
  | 'damage' | 'block' | 'draw' | 'energy' | 'buffUnits' | 'healUnits' | 'healPlayer' | 'summon' | 'weaken'
  | 'stun' | 'reflect' | 'tutor' | 'dig' | 'startBlock' | 'blockTurns' | 'damageTurns' | 'lastDamage' | 'killUnits' | 'dispel'
  | 'skipAttack' | 'blockUnits' | 'discardForDig' | 'discardForSearch' | 'discardForDraw' | 'mayDiscardSummon' | 'sacrifice' | 'revive' | 'discardDamage' | 'multiply'
  | 'healEnemy' | 'counterNext' | 'halfUnitDamage' | 'dispelOne' | 'reborn' | 'drawThenDiscard' | 'equip' | 'halve'
  | 'negateNext' | 'redirect' | 'fillTokens' | 'drawTo' | 'limiterDrain' | 'doubleSpell' | 'loseHp';
/** 'attackers' is every living enemy whose intent this turn is an attack. 'lowest' is the living enemy with the least HP. 'ally' is one of your summons, picked when the card is played. */
export type TargetRule = 'none' | 'single' | 'all' | 'other' | 'random' | 'attackers' | 'lowest' | 'ally';

export interface EffectSpec {
  kind: EffectKind;
  amount: number;
  target?: TargetRule;
  unitId?: string;
  repeat?: number;
  /** Skip this effect unless a unit with this id is on your side. */
  ifUnit?: string;
  /** Skip this effect when a unit with this id is on your side. */
  unlessUnit?: string;
  /** A sacrifice that can take any of these summons. Playing the card needs at least one of them out. */
  unitIds?: string[];
  /** Skip this effect unless an effect made you discard a card this turn. */
  ifDiscarded?: boolean;
  /** Skip this effect unless every one of these units is on your side. */
  ifUnits?: string[];
  /** Skip this effect when every one of these units is on your side. */
  unlessUnits?: string[];
  /** blockUnits only reaches summons with this keyword (a KW flag). */
  keyword?: number;
  /** Summon this unit instead when unitId is already on the field. */
  altUnitId?: string;
  /** Card tag a tutor or dig effect pulls out of the deck. */
  tag?: string;
  /** Skip unless at least this many copies of unitId are on your side. */
  minCount?: number;
  /** Multiply amount by how many copies of unitId are on your side. */
  perUnit?: boolean;
  /** This damage number stays as written. */
  fixed?: boolean;
  /** buffUnits bonus that expires at the start of your next turn, after this turn's attacks. */
  temporary?: boolean;
  /** How many turns a blockTurns or damageTurns effect lasts, including the turn it is played. */
  turns?: number;
  /** blockTurns/damageTurns that skip the turn it is played: block lands at your next turn starts, damage at each enemy turn start. */
  later?: boolean;
  /** Runs only when the effect just before it on the card did not meet its conditions. */
  otherwise?: boolean;
  /** The card cannot be played unless every one of these summons is on your side. */
  requires?: string[];
  /** drawThenDiscard: how many cards to discard after drawing. */
  discard?: number;
}

export interface CardDef {
  id: string;
  name: string;
  cost: number;
  type: CardType;
  rarity: Rarity;
  text: string;
  exhaust?: boolean;
  effects: EffectSpec[];
  /** Groups a tutor can search for, such as 'dark-magician'. */
  tags?: string[];
  /** Shared card any duelist can find, mostly in shops and events. */
  generic?: boolean;
}

export const needsTarget = (c: CardDef) => c.effects.some((e) => e.target === 'single');
export const needsAlly = (c: CardDef) => c.effects.some((e) => e.target === 'ally');

export interface UnitDef {
  id: string;
  name: string;
  attack: number;
  health: number;
  keywords: number;
  /** Visual key: a sprite set name ('white_dragon') or a procedural creature style. */
  art: string;
  /** Extra size on top of the art set's scale. 1 is the normal size. */
  scale?: number;
  /** Never attacks, even with attack buffs. */
  neverAttacks?: boolean;
  /** A token: any number can be out, and it is not remembered once destroyed. */
  token?: boolean;
}

export type IntentKind = 'attack' | 'attackUnits' | 'sweep' | 'hunt' | 'block' | 'buff' | 'charge';
/** Brute hits the player. Sweeper hits you and every summon. Hunter hits your highest-attack summon. */
export type EnemyRole = 'brute' | 'sweeper' | 'hunter';

export interface IntentSpec {
  kind: IntentKind;
  amount: number;
  hits?: number;
  weight?: number;
}

export type EnemyTier = 'normal' | 'elite' | 'boss';

export interface EnemyDef {
  id: string;
  name: string;
  maxHealth: number;
  tier: EnemyTier;
  keywords: number;
  mode: 'cycle' | 'weighted';
  intents: IntentSpec[];
  art: string;
  role: EnemyRole;
}

export interface EncounterDef {
  id: string;
  tier: EnemyTier;
  minFloor: number;
  enemies: string[];
}

/** One run of description text. Bold runs are highlighted keywords. */
export type DescPart = string | { text: string; bold?: boolean };
/** Paragraphs of a character description. Nothing here is painted into the frame. */
export type CharacterDescription = DescPart[][];

/** A playable summoner: art set, health and starting deck. */
export interface CharacterDef {
  id: string;
  name: string;
  title: string;
  art: string;
  maxHp: number;
  starterDeck: string[];
  blurb: string;
  /** Select-screen copy. Paragraphs, with keywords marked bold. */
  description: CharacterDescription;
  /** Energy refilled each turn. Defaults to 3. */
  energy?: number;
  /** Cards this character can be offered on the path, including extra copies of the starter. */
  rewardCards?: string[];
  /** Optional cosmetic looks (sprite sets) the player can toggle on the select screen. */
  looks?: { id: string; label: string; art: string; name?: string; title?: string; blurb?: string }[];
}
