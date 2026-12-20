import { Content } from './content';
import { CardDef, EffectSpec, IntentSpec, KW, needsAlly, needsTarget } from './defs';
import { Rng } from './rng';

export interface CardInstance { uid: number; cardId: string }
export interface UnitState {
  uid: number; unitId: string; attack: number; health: number; maxHealth: number; keywords: number;
  tempAttack?: number; block?: number; rested?: boolean;
  /** Multiply: Kuriboh cancels every enemy attack this turn, then is destroyed when the enemy turn ends. */
  multiplied?: boolean;
  /** Card uids equipped to this summon. They return to hand when it leaves the field. */
  equips?: number[];
}
export interface EnemyState {
  uid: number; enemyId: string; health: number; maxHealth: number; block: number;
  strength: number; weak: number; charged: boolean; stunned: boolean; keywords: number; cursor: number; intent: IntentSpec | null;
  /** The opposing duelist. The fight is won when they fall, even if their summons remain. */
  duelist?: boolean;
  /** Set when this enemy is a monster that duelist summoned. */
  unitId?: string;
  art?: string;
  name?: string;
  /** Shrink: the next attack deals half. */
  halved?: boolean;
  /** Change of Heart: the next attack lands on another enemy. */
  redirect?: boolean;
}
export type CombatPhase = 'player' | 'won' | 'lost';

export const MAX_UNITS = 3;
export const MAX_HAND = 10;

export interface CombatState {
  turn: number; phase: CombatPhase;
  hp: number; maxHp: number; block: number; startBlock: number; energy: number; energyPerTurn: number; drawPerTurn: number;
  /** How many upcoming Blue-Eyes plays cost 0, from discarded White Stones. Lasts for the combat. */
  freeBlueEyes: number;
  /** An effect discarded a card this turn. Blue-Eyes costs 1 less while this is set. */
  discardedThisTurn: boolean;
  /** Blue-Eyes destroyed this combat that Silver's Cry has not brought back yet. */
  blueEyesLost: number;
  /** Dragon units cannot be destroyed until this clears at the start of your next turn. */
  dragonWard: boolean;
  /** Damage to a random enemy whenever an effect discards a card. Stacks for the combat. */
  discardDamage?: number;
  /** Block that returns at the start of the next few turns, then stops. */
  timedBlock: { amount: number; turns: number }[];
  /** Damage that hits the same enemy at the start of the next few turns, then stops. */
  timedDamage: { uid: number; amount: number; turns: number; enemyTurn?: boolean }[];
  /** Block each of these summons gains at the start of every turn, if it is out. */
  startUnitBlock?: Record<string, number>;
  /** Winged Kuriboh fell this turn: you and your summons take no damage until your next turn. */
  noDamage?: boolean;
  /** Summons that left the field this combat, by unit id, oldest first. Tokens don't go here. Never shuffled into the deck. */
  graveyard?: string[];
  /** Damage the next attacking enemy takes this turn (Sakuretsu Armor). */
  counterNext?: number;
  /** Damage the next enemy attack this turn can lose (Negate Attack). */
  negateNext?: number;
  /** Your summons take half damage until your next turn (Waboku). */
  halfUnitDamage?: boolean;
  /** HP each summon loses after the attacks at the end of this turn (Limiter Removal). */
  limiterDrain?: number;
  /** Spells this turn that resolve twice (Double Spell). */
  doubleNext?: number;
  /** Most HP you or any one summon lost during the enemy phase that just finished. */
  lastDamageTaken: number;
  /** HP you lost since the current turn began. Compared with each summon at the next turn. */
  damageTaken: number;
  draw: CardInstance[]; hand: CardInstance[]; discard: CardInstance[]; exhausted: CardInstance[];
  units: (UnitState | null)[]; enemies: EnemyState[]; nextUid: number;
}

/** Ordered log of what happened; the scene replays these as animations. */
export type CombatEvent =
  | { t: 'turnStarted'; turn: number }
  | { t: 'cardDrawn'; uid: number; cardId: string }
  | { t: 'shuffled'; count: number }
  | { t: 'cardPlayed'; uid: number; cardId: string; target: number }
  | { t: 'cardDiscarded'; uid: number }
  | { t: 'cardExhausted'; uid: number }
  | { t: 'energy'; value: number }
  | { t: 'playerBlock'; value: number }
  | { t: 'playerDamaged'; source: number; amount: number }
  | { t: 'playerHealed'; amount: number }
  | { t: 'unitSummoned'; uid: number; unitId: string; slot: number }
  | { t: 'unitAttacked'; uid: number; target: number; amount: number }
  | { t: 'unitDamaged'; uid: number; source: number; amount: number }
  | { t: 'unitBlock'; uid: number; value: number }
  | { t: 'unitHealed'; uid: number; amount: number }
  | { t: 'unitBuffed'; uid: number; attack: number }
  | { t: 'unitDied'; uid: number; slot: number }
  | { t: 'attackCancelled'; uid: number; source: number }
  | { t: 'intentSet'; uid: number }
  | { t: 'enemyActed'; uid: number; kind: IntentSpec['kind'] }
  | { t: 'enemyDamaged'; uid: number; source: number; amount: number }
  | { t: 'enemyBlock'; uid: number; value: number }
  | { t: 'enemyBuffed'; uid: number; strength: number }
  | { t: 'enemyWeakened'; uid: number; weak: number }
  | { t: 'enemyCharged'; uid: number }
  | { t: 'enemyDispelled'; uid: number }
  | { t: 'enemyDied'; uid: number }
  | { t: 'enemySummoned'; uid: number }
  | { t: 'enemyHealed'; uid: number; amount: number }
  | { t: 'oppTurn' }
  | { t: 'oppPlayed'; uid: number; cardId: string }
  | { t: 'won' } | { t: 'lost' };

export type PlayResult = 'ok' | 'notPlayerTurn' | 'badIndex' | 'noEnergy' | 'needsTarget' | 'badTarget' | 'noSlot' | 'needsReplace' | 'unmet' | 'duplicate' | 'choosing';

/** A card the player still has to pick: a deck search, a discard, or a summon to replace. */
export interface CardChoice {
  cards: CardInstance[];
  tag: string;
  mode: 'dig' | 'discard' | 'confirm' | 'replace' | 'reborn';
  /** Reborn only: each card is a Graveyard summon. The picked one returns with this percent of its max HP. */
  rebornHealth?: number;
  /** After the discard is paid, look at the top of the deck. */
  thenDig?: { amount: number; tag: string; bottom?: boolean };
  /** After the discard is paid, search the whole draw pile for up to this many tagged cards. */
  thenSearch?: { amount: number; tag: string };
  /** Cards still allowed from this search. One when absent. */
  picksLeft?: number;
  /** After the discard is paid, draw this many. Discarding bonusFor draws one more. */
  thenDraw?: { amount: number; bonusFor?: string };
  /** Unchosen search cards go to the bottom of the deck instead of being shuffled back. */
  bottomRest?: boolean;
  /** How many discards are still owed, and the size of the whole cost. */
  discardsLeft?: number;
  discardTotal?: number;
  /** After the discards are paid, summon this unit from hand, deck, or discard. */
  thenSummon?: string;
}

const has = (k: number, f: number) => (k & f) !== 0;

/**
 * Pure combat rules. Every command resolves instantly and appends to `events`.
 * The fight opens with 5 cards. Later turns keep the hand and draw 1. endTurn(): units attack left to right,
 * enemies execute their visible intent and roll the next one.
 */
export class Combat {
  events: CombatEvent[] = [];
  /** Set while the player is looking at the top of the deck or choosing a discard. Not part of the saved fight. */
  choice: CardChoice | null = null;
  /** Yugi's hand when this fight is a duel. Absent in a normal encounter. */
  private opp: {
    energy: number; energyPerTurn: number; startBlock: number;
    draw: CardInstance[]; hand: CardInstance[]; discard: CardInstance[]; exhausted: CardInstance[];
    lastDamageTaken: number; damageTaken: number; unitDamage: Map<number, number>;
  } | null = null;
  /** Negate Attack damage still left to soak during the attack that is resolving. */
  private negating = 0;
  /** The summon an ally-targeted card was aimed at. */
  private allyAim: UnitState | null = null;
  /** Uid of the card currently resolving, so an equip can find its way back to hand. */
  private playingUid = 0;
  /** The summon this card just resolved was a heal, so its damage does not also happen. */
  private summonHealedInstead = false;
  /** HP each summon has lost since the turn began, so two summons hit for 6 count as 6, not 12. */
  private unitDamage = new Map<number, number>();
  readonly s: CombatState;

  private constructor(readonly content: Content, readonly rng: Rng, s: CombatState) { this.s = s; }

  static start(content: Content, deck: string[], enemyIds: string[], hp: number, maxHp: number, rng: Rng, energyPerTurn = 3): Combat {
    const s: CombatState = {
      turn: 0, phase: 'player', hp, maxHp, block: 0, startBlock: 0, energy: 0, energyPerTurn, drawPerTurn: 1,
      freeBlueEyes: 0, discardedThisTurn: false, blueEyesLost: 0, dragonWard: false, timedBlock: [], timedDamage: [], lastDamageTaken: 0, damageTaken: 0,
      draw: [], hand: [], discard: [], exhausted: [], units: [null, null, null], enemies: [], nextUid: 1,
    };
    const c = new Combat(content, rng, s);
    for (const id of deck) s.draw.push({ uid: s.nextUid++, cardId: content.card(id).id });
    rng.shuffle(s.draw);
    for (const id of enemyIds) {
      const d = content.enemy(id);
      s.enemies.push({ uid: s.nextUid++, enemyId: d.id, health: d.maxHealth, maxHealth: d.maxHealth, block: 0,
        strength: 0, weak: 0, charged: false, stunned: false, keywords: d.keywords, cursor: 0, intent: null });
    }
    for (const e of s.enemies) c.rollIntent(e);
    c.beginTurn();
    return c;
  }

  /**
   * Kaiba (or whoever is passed in) against an AI duelist who plays their own deck.
   * The duelist stands as an enemy. Their summons join that side. Beating the duelist wins.
   */
  static startDuel(
    content: Content, deck: string[], hp: number, maxHp: number, energyPerTurn: number,
    opponent: { name: string; art: string; hp: number; energy: number; deck: string[] }, rng: Rng,
  ): Combat {
    const s: CombatState = {
      turn: 0, phase: 'player', hp, maxHp, block: 0, startBlock: 0, energy: 0, energyPerTurn, drawPerTurn: 1,
      freeBlueEyes: 0, discardedThisTurn: false, blueEyesLost: 0, dragonWard: false, timedBlock: [], timedDamage: [], lastDamageTaken: 0, damageTaken: 0,
      draw: [], hand: [], discard: [], exhausted: [], units: [null, null, null], enemies: [], nextUid: 1,
    };
    const c = new Combat(content, rng, s);
    for (const id of deck) s.draw.push({ uid: s.nextUid++, cardId: content.card(id).id });
    rng.shuffle(s.draw);
    c.opp = {
      energy: 0, energyPerTurn: opponent.energy, startBlock: 0,
      draw: [], hand: [], discard: [], exhausted: [],
      lastDamageTaken: 0, damageTaken: 0, unitDamage: new Map(),
    };
    for (const id of opponent.deck) c.opp.draw.push({ uid: s.nextUid++, cardId: content.card(id).id });
    rng.shuffle(c.opp.draw);
    s.enemies.push({
      uid: s.nextUid++, enemyId: 'yugi', health: opponent.hp, maxHealth: opponent.hp, block: 0,
      strength: 0, weak: 0, charged: false, stunned: false, keywords: 0, cursor: 0, intent: null,
      duelist: true, art: opponent.art, name: opponent.name,
    });
    c.oppDraw(5);
    c.beginTurn();
    return c;
  }

  /** Cards in the opposing duelist's hand. 0 when this is not a duel. */
  opponentHand(): number { return this.opp?.hand.length ?? 0; }

  // ---------------------------------------------------------------- queries
  cardDef(ci: CardInstance): CardDef { return this.content.card(ci.cardId); }

  /** A card as the current choice shows it. The Monster Reborn picker shows Graveyard summons with the stats they'd return at. */
  choiceDef(ci: CardInstance): CardDef {
    if (this.choice?.mode !== 'reborn') return this.cardDef(ci);
    const d = this.graveyardCard(ci.cardId, this.choice.rebornHealth ?? 100);
    return this.rebornFits(ci.cardId) ? d : { ...d, text: 'Already on the field as many times as allowed.' };
  }
  freeSlot(): number { return this.s.units.findIndex((u) => u === null); }

  /** Dark Magician and Dark Magician Girl are both already out, so this summon would be a duplicate. */
  private bothMagiciansOut(fx: EffectSpec): boolean {
    if (!fx.altUnitId || !fx.unitId) return false;
    const present = (id: string) => this.s.units.some((u) => u?.unitId === id);
    return present(fx.unitId) && present(fx.altUnitId);
  }

  private blueEyesCount(): number {
    return this.s.units.filter((u) => u?.unitId === 'blue_eyes').length;
  }

  /** Which summon this effect would put down, after a magician swaps to the other one. */
  private summonTarget(fx: EffectSpec): string {
    let id = fx.unitId ?? '';
    if (fx.altUnitId && this.s.units.some((u) => u?.unitId === id)) id = fx.altUnitId;
    return id;
  }

  /** Blue-Eyes may stand three times and tokens fill any slot. Every other summon is limited to one. */
  private summonCap(id: string): number { return id === 'blue_eyes' ? 3 : this.content.unit(id).token ? MAX_UNITS : 1; }

  private summonCount(id: string): number {
    return this.s.units.filter((u) => u?.unitId === id).length;
  }

  /** A card whose summon is already at its limit, and that has no heal-instead rule. */
  private summonBlocked(d: CardDef): boolean {
    return d.effects.some((fx) => {
      if (fx.kind !== 'summon' || this.bothMagiciansOut(fx) || !this.conditionsMet(fx)) return false;
      const id = this.summonTarget(fx);
      if (id === 'blue_eyes' && this.blueEyesCount() >= 3) return false;
      return !!id && this.summonCount(id) >= this.summonCap(id);
    });
  }

  /** A fourth Blue-Eyes heals instead of taking a slot, the same way a duplicate magician does. */
  private summonNeedsSlot(fx: EffectSpec): boolean {
    if (fx.kind === 'revive') return !(fx.unitId === 'blue_eyes' && this.blueEyesCount() >= 3);
    if (fx.kind === 'reborn') return true;
    if (fx.kind !== 'summon') return false;
    if (this.bothMagiciansOut(fx) || !this.conditionsMet(fx)) return false;
    const id = this.summonTarget(fx);
    if (id === 'blue_eyes' && this.blueEyesCount() >= 3) return false;
    return true;
  }

  canPlay(i: number): PlayResult {
    const s = this.s;
    if (this.choice) return 'choosing';
    if (s.phase !== 'player') return 'notPlayerTurn';
    if (i < 0 || i >= s.hand.length) return 'badIndex';
    const d = this.cardDef(s.hand[i]);
    if (this.costOf(d) > s.energy) return 'noEnergy';
    if (this.summonBlocked(d)) return 'duplicate';
    if (d.effects.some((e) => e.requires && !e.requires.every((id) => this.summonCount(id) > 0))) return 'unmet';
    if (d.effects.some((e) => e.kind === 'revive' && !this.canRevive(e.unitId ?? ''))) return 'unmet';
    if (d.effects.some((e) => e.unitIds && !e.unitIds.some((id) => this.summonCount(id) > 0))) return 'unmet';
    if (d.effects.some((e) => e.kind === 'reborn') && !(s.graveyard ?? []).some((id) => this.rebornFits(id))) return 'unmet';
    if (needsAlly(d) && !s.units.some((u) => u)) return 'unmet';
    if (d.effects.some((e) => e.kind === 'fillTokens') && this.freeSlot() < 0) return 'noSlot';
    if (d.effects.some((e) => e.kind === 'loseHp' && s.hp <= e.amount)) return 'unmet';
    const needs = d.effects.filter((e) => this.summonNeedsSlot(e)).length;
    const freeing = d.effects.filter((e) => e.kind === 'sacrifice').reduce((n, e) => n + Math.max(1, e.amount), 0);
    const open = s.units.filter((u) => !u).length;
    if (needs > open + freeing) {
      const occupied = s.units.filter((u) => u).length;
      if (needs === open + freeing + 1 && occupied > 0) return 'needsReplace';
      return 'noSlot';
    }
    if (d.effects.some((e) => e.minCount && s.units.filter((u) => u?.unitId === e.unitId).length < e.minCount)) return 'unmet';
    return 'ok';
  }

  /** Per-hit damage the shown intent will deal, after strength, weak and charge. */
  intentDamage(e: EnemyState): number {
    if (!e.intent) return 0;
    let n = 0;
    if (e.intent.kind === 'attack' || e.intent.kind === 'sweep' || e.intent.kind === 'hunt') n = Math.max(0, (e.intent.amount + e.strength - e.weak) * (e.charged ? 2 : 1));
    else if (e.intent.kind === 'attackUnits') n = Math.max(0, e.intent.amount + e.strength - e.weak);
    return e.halved ? Math.floor(n / 2) : n;
  }

  // ---------------------------------------------------------------- commands
  play(i: number, targetIndex = -1, replaceSlot = -1): PlayResult {
    const why = this.canPlay(i);
    const replacing = why === 'needsReplace';
    if (replacing) {
      if (!this.s.units[replaceSlot]) return 'needsReplace';
    } else if (why !== 'ok') return why;
    const s = this.s;
    const ci = s.hand[i];
    const d = this.cardDef(ci);
    let target: EnemyState | null = null;
    if (this.wantsTarget(d)) {
      if (targetIndex < 0) return 'needsTarget';
      if (targetIndex >= s.enemies.length || s.enemies[targetIndex].health <= 0) return 'badTarget';
      target = s.enemies[targetIndex];
    }
    let ally: UnitState | null = null;
    if (needsAlly(d)) {
      ally = s.units[replaceSlot] ?? null;
      if (!ally) return 'needsTarget';
    }
    s.hand.splice(i, 1);
    const paid = this.costOf(d);
    if (d.id === 'blue_eyes' && s.freeBlueEyes > 0) s.freeBlueEyes -= 1;
    this.setEnergy(s.energy - paid);
    if (replacing) this.removeUnit(replaceSlot);
    this.emit({ t: 'cardPlayed', uid: ci.uid, cardId: d.id, target: target?.uid ?? 0 });
    this.allyAim = ally;
    this.playingUid = ci.uid;
    const twice = d.type === 'spell' && (s.doubleNext ?? 0) > 0;
    if (twice) s.doubleNext! -= 1;
    for (let pass = 0; pass < (twice ? 2 : 1) && s.phase === 'player'; pass++) {
      this.summonHealedInstead = false;
      let prevMet = true;
      for (const fx of d.effects) {
        if (fx.otherwise && prevMet) continue;
        if (!fx.otherwise) prevMet = this.conditionsMet(fx);
        if (this.summonHealedInstead && fx.kind === 'damage') continue;
        for (let r = 0; r < Math.max(1, fx.repeat ?? 1); r++) this.resolve(fx, target);
        if (s.phase !== 'player') break;
      }
    }
    this.allyAim = null;
    if (d.exhaust || d.type === 'power') { s.exhausted.push(ci); this.emit({ t: 'cardExhausted', uid: ci.uid }); }
    else { s.discard.push(ci); this.emit({ t: 'cardDiscarded', uid: ci.uid }); }
    return 'ok';
  }

  /** Summons that will swing when the turn ends, left to right. */
  attackers(): UnitState[] {
    return this.s.units.filter((u): u is UnitState => !!u && !u.rested && u.attack > 0 && !this.content.unit(u.unitId).neverAttacks);
  }

  /** Only Flying, Ranged, Dragon, and Mage summons can hit a Flying enemy. */
  canReach(u: UnitState, e: EnemyState): boolean {
    const reachesFlying = has(u.keywords, KW.Flying) || has(u.keywords, KW.Ranged) || has(u.keywords, KW.Dragon) || has(u.keywords, KW.Mage);
    return e.health > 0 && !(has(e.keywords, KW.Flying) && !reachesFlying);
  }

  /**
   * targets maps a summon's uid to the enemy uid the player picked for it.
   * A summon with no pick, or whose pick has died, hits the leftmost enemy it can reach.
   */
  endTurn(targets: Record<number, number> = {}): void {
    const s = this.s;
    if (this.choice || s.phase !== 'player') return;
    for (const u of this.attackers()) {
      const swings = has(u.keywords, KW.Echo) ? 2 : 1;
      for (let k = 0; k < swings && s.phase === 'player'; k++) {
        const picked = s.enemies.find((e) => e.uid === targets[u.uid]);
        this.unitAttack(u, picked);
      }
      if (s.phase !== 'player') break;
    }
    if (s.phase !== 'player') return;
    if (s.limiterDrain) {
      for (let slot = 0; slot < MAX_UNITS; slot++) {
        const u = s.units[slot];
        if (!u) continue;
        const lost = Math.min(u.health, s.limiterDrain);
        u.health -= lost;
        this.emit({ t: 'unitDamaged', uid: u.uid, source: 0, amount: lost });
        if (u.health <= 0) this.unitDestroyed(slot, 0);
      }
      s.limiterDrain = 0;
    }
    for (const hit of s.timedDamage) {
      if (!hit.enemyTurn) continue;
      const e = s.enemies.find((x) => x.uid === hit.uid);
      if (e) this.damageEnemy(e, hit.amount, 0);
      hit.turns--;
    }
    s.timedDamage = s.timedDamage.filter((h) => h.turns > 0);
    if (s.phase !== 'player') return;
    if (this.opp) {
      this.oppTakeTurn();
      if (s.phase !== 'player') return;
      this.endMultiply();
      this.beginTurn();
      return;
    }
    for (const e of s.enemies) {
      if (e.health <= 0) continue;
      e.block = 0;
      this.enemyAct(e);
      if (s.phase !== 'player') return;
      this.rollIntent(e);
    }
    this.endMultiply();
    this.beginTurn();
  }

  // ---------------------------------------------------------------- internals
  private emit(e: CombatEvent) { this.events.push(e); }

  private beginTurn() {
    const s = this.s;
    let highest = s.damageTaken;
    for (const n of this.unitDamage.values()) if (n > highest) highest = n;
    s.lastDamageTaken = highest;
    s.damageTaken = 0;
    this.unitDamage.clear();
    s.dragonWard = false;
    s.counterNext = 0; s.negateNext = 0; s.halfUnitDamage = false; s.doubleNext = 0;
    for (const u of s.units) if (u) {
      if (u.tempAttack) {
        u.attack = Math.max(0, u.attack - u.tempAttack);
        u.tempAttack = 0;
        this.emit({ t: 'unitBuffed', uid: u.uid, attack: u.attack });
      }
      u.rested = false;
      if (u.block) { u.block = 0; this.emit({ t: 'unitBlock', uid: u.uid, value: 0 }); }
    }
    if (s.turn > 0 && this.summonCount('azure_eyes') > 0) {
      for (const u of s.units) if (u) { u.block = (u.block ?? 0) + 4; this.emit({ t: 'unitBlock', uid: u.uid, value: u.block }); }
    }
    const opening = s.turn === 0;
    s.discardedThisTurn = false;
    s.turn++;
    if (s.block !== 0) { s.block = 0; this.emit({ t: 'playerBlock', value: 0 }); }
    if (s.startBlock > 0) { s.block = s.startBlock; this.emit({ t: 'playerBlock', value: s.block }); }
    let fromTurns = 0;
    for (const b of s.timedBlock) { s.block += b.amount; fromTurns += b.amount; b.turns--; }
    s.timedBlock = s.timedBlock.filter((b) => b.turns > 0);
    if (fromTurns > 0) this.emit({ t: 'playerBlock', value: s.block });
    for (const [id, amount] of Object.entries(s.startUnitBlock ?? {}))
      for (const u of s.units) if (u?.unitId === id) { u.block = (u.block ?? 0) + amount; this.emit({ t: 'unitBlock', uid: u.uid, value: u.block }); }
    s.noDamage = false;
    this.emit({ t: 'turnStarted', turn: s.turn });
    for (const hit of s.timedDamage) {
      if (hit.enemyTurn) continue;
      const e = s.enemies.find((x) => x.uid === hit.uid);
      if (e) this.damageEnemy(e, hit.amount, 0);
      hit.turns--;
    }
    s.timedDamage = s.timedDamage.filter((h) => h.turns > 0 || h.enemyTurn);
    this.setEnergy(s.energyPerTurn);
    this.drawCards(opening ? 5 : s.drawPerTurn);
  }

  private drawCards(n: number) {
    const s = this.s;
    for (let i = 0; i < n; i++) {
      if (s.hand.length >= MAX_HAND) return;
      if (!s.draw.length) {
        if (!s.discard.length) return;
        s.draw.push(...s.discard);
        s.discard.length = 0;
        this.rng.shuffle(s.draw);
        this.emit({ t: 'shuffled', count: s.draw.length });
      }
      const ci = s.draw.pop()!;
      s.hand.push(ci);
      this.emit({ t: 'cardDrawn', uid: ci.uid, cardId: ci.cardId });
    }
  }

  private setEnergy(v: number) { this.s.energy = v; this.emit({ t: 'energy', value: v }); }

  /** Whether playing this card now asks for an enemy: some single-target effect on it would run. */
  wantsTarget(d: CardDef): boolean {
    return needsTarget(d) && d.effects.some((fx) => fx.target === 'single' && this.conditionsMet(fx));
  }

  /** The ifUnit/unlessUnit/ifDiscarded/ifUnits/unlessUnits/minCount gates on one effect, as the board stands now. */
  private conditionsMet(fx: EffectSpec): boolean {
    const s = this.s;
    if (fx.ifUnit && !s.units.some((u) => u?.unitId === fx.ifUnit)) return false;
    if (fx.unlessUnit && s.units.some((u) => u?.unitId === fx.unlessUnit)) return false;
    if (fx.ifDiscarded && !s.discardedThisTurn) return false;
    if (fx.ifUnits && !fx.ifUnits.every((id) => s.units.some((u) => u?.unitId === id))) return false;
    if (fx.unlessUnits && fx.unlessUnits.every((id) => s.units.some((u) => u?.unitId === id))) return false;
    if (fx.minCount && s.units.filter((u) => u?.unitId === fx.unitId).length < fx.minCount) return false;
    return true;
  }

  private resolve(fx: EffectSpec, chosen: EnemyState | null) {
    const s = this.s;
    if (!this.conditionsMet(fx)) return;
    switch (fx.kind) {
      case 'damage': {
        const amount = fx.perUnit && fx.unitId ? fx.amount * this.summonCount(fx.unitId) : fx.amount;
        for (const e of this.targets(fx.target ?? 'none', chosen)) this.damageEnemy(e, amount, 0);
        break;
      }
      case 'block': s.block += fx.amount; this.emit({ t: 'playerBlock', value: s.block }); break;
      case 'draw': this.drawCards(fx.amount); break;
      case 'drawTo': this.drawCards(Math.max(0, fx.amount - s.hand.length)); break;
      case 'drawThenDiscard': {
        this.drawCards(fx.amount);
        const n = Math.min(fx.discard ?? 0, s.hand.length);
        if (n > 0 && !this.choice) this.openDiscard(n, n);
        break;
      }
      case 'healEnemy':
        for (const e of this.targets(fx.target ?? 'lowest', chosen)) {
          const h = Math.min(fx.amount, e.maxHealth - e.health);
          e.health += h;
          if (h > 0) this.emit({ t: 'enemyHealed', uid: e.uid, amount: h });
        }
        break;
      case 'dispelOne':
        for (const e of this.targets(fx.target ?? 'single', chosen)) {
          if (e.strength > 0) e.strength = 0; else e.charged = false;
          this.emit({ t: 'enemyDispelled', uid: e.uid });
        }
        break;
      case 'halve': for (const e of this.targets(fx.target ?? 'single', chosen)) e.halved = true; break;
      case 'redirect': for (const e of this.targets(fx.target ?? 'single', chosen)) e.redirect = true; break;
      case 'counterNext': s.counterNext = (s.counterNext ?? 0) + fx.amount; break;
      case 'negateNext': s.negateNext = (s.negateNext ?? 0) + fx.amount; break;
      case 'halfUnitDamage': s.halfUnitDamage = true; break;
      case 'limiterDrain': s.limiterDrain = (s.limiterDrain ?? 0) + fx.amount; break;
      case 'doubleSpell': s.doubleNext = (s.doubleNext ?? 0) + Math.max(1, fx.amount); break;
      case 'loseHp': {
        const lost = Math.min(fx.amount, s.hp - 1);
        s.hp -= lost;
        this.emit({ t: 'playerDamaged', source: 0, amount: lost });
        break;
      }
      case 'equip': {
        const u = this.allyAim;
        if (!u) break;
        u.attack += fx.amount;
        (u.equips ??= []).push(this.playingUid);
        this.emit({ t: 'unitBuffed', uid: u.uid, attack: u.attack });
        break;
      }
      case 'reborn':
        if (this.choice?.mode === 'reborn') this.choice.picksLeft = (this.choice.picksLeft ?? 1) + 1;
        else this.openReborn(fx.amount, 1);
        break;
      case 'fillTokens':
        while (this.freeSlot() >= 0 && this.placeUnit(fx.unitId ?? '')) { /* one token per empty slot */ }
        break;
      case 'energy': this.setEnergy(s.energy + fx.amount); break;
      case 'buffUnits':
        for (const u of s.units) if (u && (!fx.unitId || u.unitId === fx.unitId)) {
          u.attack += fx.amount;
          if (fx.temporary) u.tempAttack = (u.tempAttack ?? 0) + fx.amount;
          this.emit({ t: 'unitBuffed', uid: u.uid, attack: u.attack });
        }
        break;
      case 'healUnits':
        for (const u of s.units) if (u) {
          const h = Math.min(fx.amount, u.maxHealth - u.health); u.health += h; this.emit({ t: 'unitHealed', uid: u.uid, amount: h });
        }
        break;
      case 'healPlayer': {
        const h = Math.min(fx.amount, s.maxHp - s.hp); s.hp += h; this.emit({ t: 'playerHealed', amount: h }); break;
      }
      case 'summon': {
        let id = fx.unitId!;
        if (fx.altUnitId && s.units.some((u) => u?.unitId === id)) id = fx.altUnitId;
        if (this.bothMagiciansOut(fx)) {
          for (const u of s.units) if (u && (u.unitId === fx.unitId || u.unitId === fx.altUnitId)) {
            u.block = (u.block ?? 0) + fx.amount;
            this.emit({ t: 'unitBlock', uid: u.uid, value: u.block });
          }
          this.summonHealedInstead = true;
          break;
        }
        this.placeUnit(id);
        break;
      }
      case 'weaken':
        for (const e of this.targets(fx.target ?? 'none', chosen)) { e.weak += fx.amount; this.emit({ t: 'enemyWeakened', uid: e.uid, weak: e.weak }); }
        break;
      case 'stun':
        for (const e of this.targets(fx.target ?? 'all', chosen)) e.stunned = true;
        break;
      case 'reflect':
        for (const e of this.targets(fx.target ?? 'all', chosen)) {
          const back = fx.amount > 0 ? Math.min(fx.amount, this.incomingAttack(e)) : this.incomingAttack(e);
          if (back > 0) this.damageEnemy(e, back, 0);
        }
        break;
      case 'tutor': this.tutor(fx.tag ?? ''); break;
      case 'dig': this.dig(fx.amount, fx.tag ?? ''); break;
      case 'discardForDig': {
        if (!s.hand.length || this.choice) break;
        this.choice = { mode: 'discard', cards: s.hand.slice(), tag: '', thenDig: { amount: fx.amount, tag: fx.tag ?? '', bottom: true } };
        break;
      }
      case 'discardForSearch': {
        if (!s.hand.length || this.choice) break;
        this.choice = { mode: 'discard', cards: s.hand.slice(), tag: '', thenSearch: { amount: fx.amount, tag: fx.tag ?? '' } };
        break;
      }
      case 'discardForDraw': {
        if (!s.hand.length || this.choice) break;
        this.choice = { mode: 'discard', cards: s.hand.slice(), tag: '', thenDraw: { amount: fx.amount, bonusFor: fx.unitId } };
        break;
      }
      case 'mayDiscardSummon': this.offerOptionalSummon(fx.amount, fx.unitId ?? ''); break;
      case 'sacrifice': {
        let left = Math.max(1, fx.amount);
        // unitIds is a preference order: the first listed summon on the field goes first.
        for (const want of fx.unitIds ?? [fx.unitId]) {
          for (let slot = 0; slot < MAX_UNITS && left > 0; slot++) {
            const u = s.units[slot];
            if (!u || (want && u.unitId !== want)) continue;
            this.removeUnit(slot);
            left--;
          }
        }
        break;
      }
      case 'blockUnits':
        for (const u of s.units) if (u && (!fx.unitId || u.unitId === fx.unitId) && (!fx.keyword || (u.keywords & fx.keyword))) {
          u.block = (u.block ?? 0) + fx.amount;
          this.emit({ t: 'unitBlock', uid: u.uid, value: u.block });
        }
        break;
      case 'skipAttack':
        for (const u of s.units) if (u && (!fx.unitId || u.unitId === fx.unitId)) u.rested = true;
        break;
      case 'startBlock':
        if (fx.unitId) (s.startUnitBlock ??= {})[fx.unitId] = (s.startUnitBlock[fx.unitId] ?? 0) + fx.amount;
        else s.startBlock += fx.amount;
        break;
      case 'blockTurns': {
        if (fx.later) { s.timedBlock.push({ amount: fx.amount, turns: fx.turns ?? 1 }); break; }
        s.block += fx.amount;
        this.emit({ t: 'playerBlock', value: s.block });
        const later = Math.max(0, (fx.turns ?? 1) - 1);
        if (later > 0) s.timedBlock.push({ amount: fx.amount, turns: later });
        break;
      }
      case 'damageTurns': {
        const hits = this.targets(fx.target ?? 'single', chosen);
        if (fx.later) {
          for (const e of hits) s.timedDamage.push({ uid: e.uid, amount: fx.amount, turns: fx.turns ?? 1, enemyTurn: true });
          break;
        }
        for (const e of hits) this.damageEnemy(e, fx.amount, 0);
        const later = Math.max(0, (fx.turns ?? 1) - 1);
        if (later > 0) for (const e of hits) s.timedDamage.push({ uid: e.uid, amount: fx.amount, turns: later });
        break;
      }
      case 'multiply':
        for (const u of s.units) if (u?.unitId === (fx.unitId ?? 'kuriboh')) u.multiplied = true;
        break;
      case 'lastDamage':
        for (const e of this.targets(fx.target ?? 'single', chosen)) this.damageEnemy(e, s.lastDamageTaken, 0);
        break;
      case 'dispel':
        for (const e of this.targets(fx.target ?? 'all', chosen)) {
          e.strength = 0; e.charged = false;
          this.emit({ t: 'enemyDispelled', uid: e.uid });
        }
        break;
      case 'killUnits':
        for (let slot = 0; slot < MAX_UNITS; slot++) this.removeUnit(slot);
        break;
      case 'revive': this.revive(fx.unitId ?? '', fx.amount); break;
      case 'discardDamage': s.discardDamage = (s.discardDamage ?? 0) + fx.amount; break;
    }
  }

  /** A shown card may be taken when it matches the search and the hand has room. */
  canChoose(uid: number): boolean {
    const choice = this.choice;
    if (!choice) return false;
    const ci = choice.cards.find((c) => c.uid === uid);
    if (!ci) return false;
    if (choice.mode === 'discard') return true;
    if (choice.mode === 'reborn') return this.freeSlot() >= 0 && this.rebornFits(ci.cardId);
    if (this.s.hand.length >= MAX_HAND) return false;
    return !choice.tag || !!this.cardDef(ci).tags?.includes(choice.tag);
  }

  /** Remove the summon in this slot and put the waiting one there. */
  chooseReplacement(slot: number): boolean {
    const choice = this.choice;
    if (!choice || choice.mode !== 'replace' || !choice.thenSummon) return false;
    if (!this.s.units[slot]) return false;
    const id = choice.thenSummon;
    this.choice = null;
    this.removeUnit(slot);
    this.placeUnit(id);
    return true;
  }

  /**
   * Take one of the cards currently being looked at.
   * The hand and the draw pile change only here, and a second call does nothing.
   */
  choose(uid: number): boolean {
    const choice = this.choice;
    if (!choice || !this.canChoose(uid)) return false;
    if (choice.mode === 'reborn') {
      const s = this.s;
      const at = -1 - uid;
      const id = s.graveyard![at];
      const percent = choice.rebornHealth ?? 100;
      this.choice = null;
      if (this.placeUnit(id, Math.max(1, Math.round(this.content.unit(id).health * percent / 100)))) {
        s.graveyard!.splice(at, 1);
        if (id === 'blue_eyes' && s.blueEyesLost > 0) s.blueEyesLost -= 1;
      }
      if ((choice.picksLeft ?? 1) > 1) this.openReborn(percent, choice.picksLeft! - 1);
      return true;
    }
    if (choice.mode === 'discard') {
      const i = this.s.hand.findIndex((c) => c.uid === uid);
      if (i < 0) return false;
      const [ci] = this.s.hand.splice(i, 1);
      this.discardByEffect(ci);
      const left = (choice.discardsLeft ?? 1) - 1;
      const summon = choice.thenSummon;
      const total = choice.discardTotal;
      const thenDig = choice.thenDig;
      const thenDraw = choice.thenDraw;
      const thenSearch = choice.thenSearch;
      this.choice = null;
      if (left > 0 && this.s.hand.length) this.openDiscard(left, total ?? left, summon);
      else {
        if (summon) this.summonFromZones(summon);
        if (thenDig) this.dig(thenDig.amount, thenDig.tag, thenDig.bottom);
        if (thenSearch) this.search(thenSearch.amount, thenSearch.tag);
        if (thenDraw) this.drawCards(thenDraw.amount + (thenDraw.bonusFor && ci.cardId === thenDraw.bonusFor ? 1 : 0));
      }
      return true;
    }
    if ((choice.picksLeft ?? 1) > 1) {
      const i = this.s.draw.findIndex((c) => c.uid === uid);
      if (i < 0) return false;
      const [pick] = this.s.draw.splice(i, 1);
      this.s.hand.push(pick);
      this.emit({ t: 'cardDrawn', uid: pick.uid, cardId: pick.cardId });
      this.choice = { ...choice, cards: choice.cards.filter((c) => c.uid !== uid), picksLeft: choice.picksLeft! - 1 };
      if (!this.choice.cards.some((c) => this.canChoose(c.uid))) this.passChoice();
      return true;
    }
    const offered = new Set(choice.cards.map((c) => c.uid));
    const kept: CardInstance[] = [];
    const taken: CardInstance[] = [];
    for (const ci of this.s.draw) (offered.has(ci.uid) ? taken : kept).push(ci);
    const pick = taken.find((c) => c.uid === uid);
    if (!pick) return false;
    this.s.draw = kept;
    this.s.hand.push(pick);
    this.emit({ t: 'cardDrawn', uid: pick.uid, cardId: pick.cardId });
    const rest = taken.filter((c) => c.uid !== uid);
    if (choice.bottomRest) {
      if (rest.length) this.s.draw.unshift(...rest);
    } else {
      if (rest.length) this.s.draw.push(...rest);
      this.rng.shuffle(this.s.draw);
      this.emit({ t: 'shuffled', count: this.s.draw.length });
    }
    this.choice = null;
    return true;
  }

  /** Take the optional ability that is currently being offered. */
  confirmChoice(): boolean {
    const choice = this.choice;
    if (!choice || choice.mode !== 'confirm' || !choice.thenSummon) return false;
    const left = choice.discardsLeft ?? 0;
    const total = choice.discardTotal ?? left;
    const summon = choice.thenSummon;
    this.choice = null;
    if (left > 0) this.openDiscard(left, total, summon);
    return true;
  }

  passChoice(): void {
    if (!this.choice) return;
    if (this.choice.mode === 'dig') {
      if (this.choice.bottomRest) this.sendLookedToBottom();
      else {
        this.rng.shuffle(this.s.draw);
        this.emit({ t: 'shuffled', count: this.s.draw.length });
      }
    }
    this.choice = null;
  }

  /**
   * Look at the top of the draw pile without taking those cards out of it.
   * The player confirms with choose() or sends them all back with passChoice().
   */
  private dig(n: number, tag: string, bottom = false) {
    const s = this.s;
    if (!tag || n <= 0 || this.choice) return;
    if (s.draw.length < n && s.discard.length) {
      s.draw.push(...s.discard);
      s.discard.length = 0;
      this.rng.shuffle(s.draw);
      this.emit({ t: 'shuffled', count: s.draw.length });
    }
    const take = Math.min(n, s.draw.length);
    if (!take) return;
    this.choice = { cards: s.draw.slice(-take).reverse(), tag, mode: 'dig', bottomRest: bottom };
  }

  /** Offer every tagged card in the draw pile. The player takes up to n, then the pile is shuffled. */
  private search(n: number, tag: string) {
    if (!tag || n <= 0 || this.choice) return;
    const found = this.s.draw.filter((c) => this.cardDef(c).tags?.includes(tag)).reverse();
    if (!found.length) return;
    this.choice = { cards: found, tag, mode: 'dig', picksLeft: n };
  }

  /** Move the cards that were just looked at under the rest of the draw pile. */
  private sendLookedToBottom() {
    const looked = new Set((this.choice?.cards ?? []).map((c) => c.uid));
    const rest = this.s.draw.filter((c) => looked.has(c.uid));
    const kept = this.s.draw.filter((c) => !looked.has(c.uid));
    this.s.draw = [...rest, ...kept];
  }

  /** Energy this card costs right now. Blue-Eyes drops after a discard, and a discarded White Stone makes the next one free. */
  costOf(d: CardDef): number {
    if (d.id !== 'blue_eyes') return d.cost;
    if (this.s.freeBlueEyes > 0) return 0;
    if (this.s.discardedThisTurn) return Math.max(0, d.cost - 1);
    return d.cost;
  }

  /** Ask before an optional discard cost. Skipping leaves the rest of the card as it resolved. */
  private offerOptionalSummon(discards: number, unitId: string) {
    const s = this.s;
    if (!unitId || discards <= 0 || this.choice || s.hand.length < discards) return;
    const healInstead = unitId === 'blue_eyes' && this.blueEyesCount() >= 3;
    const reachable = this.freeSlot() >= 0 || healInstead || this.s.units.some((u) => u);
    const owned = [s.hand, s.draw, s.discard].some((zone) => zone.some((c) => c.cardId === unitId));
    if (!reachable || !owned) return;
    this.choice = { mode: 'confirm', cards: [], tag: '', discardsLeft: discards, discardTotal: discards, thenSummon: unitId };
  }

  private openDiscard(left: number, total: number, summon?: string) {
    this.choice = { mode: 'discard', cards: this.s.hand.slice(), tag: '', discardsLeft: left, discardTotal: total, thenSummon: summon };
  }

  /** A card left the hand because an effect said so, not because it was played. */
  private discardByEffect(ci: CardInstance) {
    this.s.discard.push(ci);
    this.emit({ t: 'cardDiscarded', uid: ci.uid });
    this.s.discardedThisTurn = true;
    if (ci.cardId === 'white_stone') this.s.freeBlueEyes += 1;
    if (this.s.discardDamage) for (const e of this.targets('random', null)) this.damageEnemy(e, this.s.discardDamage, 0);
  }

  /** Maiden and the White Stone summon a copy that is still in hand, deck, or discard, without taking the card. */
  private summonFromZones(cardId: string) {
    const s = this.s;
    if (![s.hand, s.draw, s.discard].some((zone) => zone.some((c) => c.cardId === cardId))) return;
    const healInstead = cardId === 'blue_eyes' && this.blueEyesCount() >= 3;
    if (this.freeSlot() < 0 && !healInstead) {
      if (this.choice || !s.units.some((u) => u)) return;
      this.choice = { mode: 'replace', cards: [], tag: '', thenSummon: cardId };
      return;
    }
    this.placeUnit(cardId);
  }

  /** Every way a summon leaves the field goes through here: death, replacement, sacrifice, or an effect. */
  private removeUnit(slot: number) {
    const u = this.s.units[slot];
    if (!u) return;
    this.s.units[slot] = null;
    if (u.unitId === 'blue_eyes') this.s.blueEyesLost += 1;
    if (!this.content.unit(u.unitId).token) (this.s.graveyard ??= []).push(u.unitId);
    this.emit({ t: 'unitDied', uid: u.uid, slot });
    for (const uid of u.equips ?? []) {
      if (this.s.hand.length >= MAX_HAND) break;
      for (const pile of [this.s.discard, this.s.draw]) {
        const i = pile.findIndex((c) => c.uid === uid);
        if (i < 0) continue;
        const [ci] = pile.splice(i, 1);
        this.s.hand.push(ci);
        this.emit({ t: 'cardDrawn', uid: ci.uid, cardId: ci.cardId });
        break;
      }
    }
  }

  /** This summon could stand again without breaking its copy limit. */
  private rebornFits(id: string): boolean {
    return this.summonCount(id) < this.summonCap(id);
  }

  /**
   * Show the whole Graveyard, newest first. Summons over their copy limit are shown but can't be taken.
   * A card's uid is -1 minus its place in the Graveyard. Nothing opens without a free slot or a summon that fits.
   */
  private openReborn(percent: number, picks: number) {
    const grave = this.s.graveyard ?? [];
    if (this.choice || this.freeSlot() < 0 || !grave.some((id) => this.rebornFits(id))) return;
    const cards = grave.map((cardId, i) => ({ uid: -1 - i, cardId })).reverse();
    this.choice = { mode: 'reborn', tag: '', rebornHealth: percent, picksLeft: picks, cards };
  }

  /** A destroyed summon as a card face, for the Graveyard pile and the Monster Reborn picker. */
  graveyardCard(unitId: string, percent = 100): CardDef {
    const u = this.content.unit(unitId);
    const base = this.content.cards.get(unitId);
    const hp = Math.max(1, Math.round(u.health * percent / 100));
    return {
      id: unitId, name: u.name, cost: 0, type: 'summon', rarity: base?.rarity ?? 'rare', effects: [],
      tags: base?.tags ?? (has(u.keywords, KW.Dragon) ? ['dragon'] : undefined),
      text: percent === 100 ? `Destroyed summon (${u.attack}/${u.health}).` : `Destroyed summon. Returns at ${u.attack}/${hp}.`,
    };
  }

  /** Silver's Cry can bring back a destroyed Blue-Eyes, or call one from a Blue-Eyes card in the discard. */
  private canRevive(unitId: string): boolean {
    return this.s.blueEyesLost > 0 || this.s.discard.some((c) => c.cardId === unitId);
  }

  private revive(unitId: string, health: number) {
    const s = this.s;
    if (s.blueEyesLost > 0) {
      const placed = this.placeUnit(unitId, health);
      if (placed) {
        s.blueEyesLost -= 1;
        const g = s.graveyard?.lastIndexOf(unitId) ?? -1;
        if (g >= 0) s.graveyard!.splice(g, 1);
      }
      return;
    }
    const i = s.discard.findIndex((c) => c.cardId === unitId);
    if (i < 0) return;
    if (!this.placeUnit(unitId)) return;
    const [ci] = s.discard.splice(i, 1);
    s.exhausted.push(ci);
    this.emit({ t: 'cardExhausted', uid: ci.uid });
  }

  private healLowest(amount: number) {
    const living = this.s.units.filter((u): u is UnitState => !!u);
    if (!living.length) return;
    const lowest = living.reduce((a, b) => a.health <= b.health ? a : b);
    const h = Math.min(amount, lowest.maxHealth - lowest.health);
    lowest.health += h;
    if (h > 0) this.emit({ t: 'unitHealed', uid: lowest.uid, amount: h });
  }

  /**
   * Put a summon on the field. A fourth Blue-Eyes heals every Blue-Eyes by 5 instead.
   * Returns true only when a summon actually took a slot.
   */
  private placeUnit(id: string, health?: number): boolean {
    const s = this.s;
    if (id === 'blue_eyes' && this.blueEyesCount() >= 3) {
      this.healBlueEyes(5);
      this.summonHealedInstead = true;
      return false;
    }
    if (this.summonCount(id) >= this.summonCap(id)) return false;
    const slot = this.freeSlot();
    if (slot < 0) return false;
    const d = this.content.unit(id);
    const u: UnitState = { uid: s.nextUid++, unitId: id, attack: d.attack, health: Math.min(health ?? d.health, d.health), maxHealth: d.health, keywords: d.keywords, block: 0 };
    s.units[slot] = u;
    this.emit({ t: 'unitSummoned', uid: u.uid, unitId: d.id, slot });
    if (id === 'blue_eyes' && s.units.some((other) => other?.unitId === 'maiden')) {
      s.block += 4;
      this.emit({ t: 'playerBlock', value: s.block });
    }
    return true;
  }

  private healBlueEyes(amount: number) {
    for (const u of this.s.units) {
      if (!u || u.unitId !== 'blue_eyes') continue;
      const h = Math.min(amount, u.maxHealth - u.health);
      u.health += h;
      if (h > 0) this.emit({ t: 'unitHealed', uid: u.uid, amount: h });
    }
  }

  /** Pull the first matching card from the deck, then the discard, into hand. */
  private tutor(tag: string) {
    const s = this.s;
    if (!tag || s.hand.length >= MAX_HAND) return;
    for (const pile of [s.draw, s.discard]) {
      const i = pile.findIndex((ci) => this.cardDef(ci).tags?.includes(tag));
      if (i < 0) continue;
      const [ci] = pile.splice(i, 1);
      s.hand.push(ci);
      this.emit({ t: 'cardDrawn', uid: ci.uid, cardId: ci.cardId });
      return;
    }
  }

  /** Damage an enemy's shown attack would deal this turn, including extra hits. */
  private incomingAttack(e: EnemyState): number {
    if (!e.intent || (e.intent.kind !== 'attack' && e.intent.kind !== 'attackUnits' && e.intent.kind !== 'sweep' && e.intent.kind !== 'hunt')) return 0;
    const hits = e.intent.kind === 'attack' ? Math.max(1, e.intent.hits ?? 1) : 1;
    return this.intentDamage(e) * hits;
  }

  private targets(rule: string, chosen: EnemyState | null): EnemyState[] {
    const alive = this.s.enemies.filter((e) => e.health > 0);
    if (rule === 'single') return chosen && chosen.health > 0 ? [chosen] : [];
    if (rule === 'all') return alive;
    if (rule === 'other') return alive.filter((e) => e !== chosen);
    if (rule === 'random') return alive.length ? [this.rng.pick(alive)] : [];
    if (rule === 'lowest') return alive.length ? [alive.reduce((a, b) => (b.health < a.health ? b : a))] : [];
    if (rule === 'attackers') return alive.filter((e) => e.intent && ['attack', 'attackUnits', 'sweep', 'hunt'].includes(e.intent.kind));
    return [];
  }

  /** A forced target skips the usual front-enemy pick. */
  private unitAttack(u: UnitState, forced?: EnemyState) {
    const s = this.s;
    const idx = forced && this.canReach(u, forced) ? s.enemies.indexOf(forced) : s.enemies.findIndex((e) => this.canReach(u, e));
    if (idx < 0) return;
    this.emit({ t: 'unitAttacked', uid: u.uid, target: s.enemies[idx].uid, amount: u.attack });
    let overflow = this.damageEnemy(s.enemies[idx], u.attack, u.uid);
    if (has(u.keywords, KW.Pierce))
      for (let i = idx + 1; i < s.enemies.length && overflow > 0; i++)
        if (s.enemies[i].health > 0) overflow = this.damageEnemy(s.enemies[i], overflow, u.uid);
  }

  /** Damage through block; returns overflow past death (for Pierce). */
  private damageEnemy(e: EnemyState, amount: number, source: number): number {
    if (e.health <= 0 || amount <= 0) return 0;
    const absorbed = Math.min(e.block, amount);
    if (absorbed > 0) { e.block -= absorbed; this.emit({ t: 'enemyBlock', uid: e.uid, value: e.block }); }
    const dmg = amount - absorbed;
    const overflow = Math.max(0, dmg - e.health);
    e.health = Math.max(0, e.health - dmg);
    this.emit({ t: 'enemyDamaged', uid: e.uid, source, amount: dmg });
    if (dmg > 0) this.noteDuelDamage(e, dmg);
    if (e.health <= 0) {
      this.emit({ t: 'enemyDied', uid: e.uid });
      const duelist = this.s.enemies.find((x) => x.duelist);
      const defeated = duelist ? duelist.health <= 0 : this.s.enemies.every((x) => x.health <= 0);
      if (defeated) { this.s.phase = 'won'; this.emit({ t: 'won' }); }
    }
    return overflow;
  }

  private enemyAct(e: EnemyState) {
    const it = e.intent;
    if (!it) return;
    this.emit({ t: 'enemyActed', uid: e.uid, kind: it.kind });
    const attacking = it.kind === 'attack' || it.kind === 'attackUnits' || it.kind === 'sweep' || it.kind === 'hunt';
    const spent = () => { e.charged = false; e.weak = 0; e.halved = false; e.redirect = false; };
    if (e.stunned && attacking) {
      e.stunned = false; spent();
      return;
    }
    e.stunned = false;
    if (attacking) {
      if (this.s.counterNext) {
        const n = this.s.counterNext;
        this.s.counterNext = 0;
        this.damageEnemy(e, n, 0);
        if (e.health <= 0) return;
      }
      if (e.redirect) { this.redirectAttack(e); spent(); return; }
      if (this.kuribohCancels(e)) { spent(); return; }
      this.negating = this.s.negateNext ?? 0;
      this.s.negateNext = 0;
    }
    this.resolveIntent(e, it);
    this.negating = 0;
    if (attacking) spent();
  }

  /** Change of Heart: the whole attack lands on another enemy, or on itself for half when it is alone. */
  private redirectAttack(e: EnemyState) {
    const total = this.incomingAttack(e);
    const others = this.s.enemies.filter((x) => x !== e && x.health > 0);
    if (others.length) this.damageEnemy(this.rng.pick(others), total, e.uid);
    else this.damageEnemy(e, Math.floor(total / 2), e.uid);
  }

  private resolveIntent(e: EnemyState, it: IntentSpec) {
    switch (it.kind) {
      case 'attack': {
        const per = this.intentDamage(e);
        e.charged = false; e.weak = 0;
        for (let h = 0; h < Math.max(1, it.hits ?? 1) && this.s.phase === 'player'; h++) this.hitPlayerSide(e, per);
        break;
      }
      case 'attackUnits': {
        const per = this.intentDamage(e);
        e.weak = 0;
        for (let slot = 0; slot < MAX_UNITS; slot++) if (this.s.units[slot]) this.damageUnit(slot, per, e.uid);
        break;
      }
      case 'sweep': {
        const per = this.intentDamage(e);
        e.charged = false; e.weak = 0;
        this.hitPlayer(e, per);
        for (let slot = 0; slot < MAX_UNITS; slot++) if (this.s.units[slot]) this.damageUnit(slot, per, e.uid);
        break;
      }
      case 'hunt': {
        const per = this.intentDamage(e);
        e.charged = false; e.weak = 0;
        const k = this.kuribohSlot();
        const slot = k >= 0 ? k : this.highestAttackSlot();
        if (slot < 0) this.hitPlayerSide(e, per);
        else this.damageUnit(slot, per, e.uid);
        break;
      }
      case 'block': e.block += it.amount; this.emit({ t: 'enemyBlock', uid: e.uid, value: e.block }); break;
      case 'buff': e.strength += it.amount; this.emit({ t: 'enemyBuffed', uid: e.uid, strength: e.strength }); break;
      case 'charge': e.charged = true; this.emit({ t: 'enemyCharged', uid: e.uid }); break;
    }
  }

  /**
   * Kuriboh soaks a whole AoE, or a single-target attack of up to 12, and is destroyed doing it.
   * Multiplied, he cancels every attack of any size and stays until the enemy turn is over.
   */
  private kuribohCancels(e: EnemyState): boolean {
    const slot = this.kuribohSlot();
    if (slot < 0 || !e.intent) return false;
    const k = this.s.units[slot]!;
    const aoe = e.intent.kind === 'sweep' || e.intent.kind === 'attackUnits';
    if (!k.multiplied && !aoe && this.incomingAttack(e) > 12) return false;
    this.emit({ t: 'attackCancelled', uid: k.uid, source: e.uid });
    if (!k.multiplied) this.removeUnit(slot);
    return true;
  }

  /** The multiplied Kuriboh is used up once every enemy has acted. */
  private endMultiply() {
    const slot = this.s.units.findIndex((u) => u?.multiplied);
    if (slot >= 0) this.removeUnit(slot);
  }

  /** The summon a Hunter hits. Ties go to the leftmost slot. */
  private highestAttackSlot(): number {
    let best = -1;
    for (let slot = 0; slot < MAX_UNITS; slot++) {
      const u = this.s.units[slot];
      if (!u) continue;
      if (best < 0 || u.attack > this.s.units[best]!.attack) best = slot;
    }
    return best;
  }

  /** Kuriboh draws every single-target attack while he is out. */
  private kuribohSlot(): number {
    return this.s.units.findIndex((u) => u?.unitId === 'kuriboh');
  }

  /** Single-target enemy hit: Kuriboh takes it, then the leftmost Guard unit, else the player through block. */
  private hitPlayerSide(e: EnemyState, amount: number) {
    const s = this.s;
    const k = this.kuribohSlot();
    if (k >= 0) { this.damageUnit(k, amount, e.uid); return; }
    const g = s.units.findIndex((u) => u && has(u.keywords, KW.Guard));
    if (g >= 0) { this.damageUnit(g, amount, e.uid); return; }
    this.hitPlayer(e, amount);
  }

  /** A hit that lands on the player, through block. Sweepers use this so a Guard does not soak the whole swing. */
  private hitPlayer(e: EnemyState, amount: number) {
    const s = this.s;
    if (s.noDamage) amount = 0;
    const cut = Math.min(this.negating, amount);
    this.negating -= cut; amount -= cut;
    const absorbed = Math.min(s.block, amount);
    if (absorbed > 0) { s.block -= absorbed; this.emit({ t: 'playerBlock', value: s.block }); }
    const dmg = amount - absorbed;
    s.hp = Math.max(0, s.hp - dmg);
    s.damageTaken += dmg;
    this.emit({ t: 'playerDamaged', source: e.uid, amount: dmg });
    if (s.hp <= 0) { s.phase = 'lost'; this.emit({ t: 'lost' }); }
  }

  private damageUnit(slot: number, amount: number, source: number) {
    const u = this.s.units[slot];
    if (!u || amount <= 0) return;
    if (this.s.halfUnitDamage) amount = Math.ceil(amount / 2);
    const cut = Math.min(this.negating, amount);
    this.negating -= cut; amount -= cut;
    if (this.s.noDamage || amount <= 0) { this.emit({ t: 'unitDamaged', uid: u.uid, source, amount: 0 }); return; }
    let left = amount;
    const block = u.block ?? 0;
    if (block > 0) {
      const absorbed = Math.min(block, left);
      u.block = block - absorbed;
      left -= absorbed;
      this.emit({ t: 'unitBlock', uid: u.uid, value: u.block });
    }
    if (left <= 0) {
      this.emit({ t: 'unitDamaged', uid: u.uid, source, amount: 0 });
      return;
    }
    const warded = this.s.dragonWard && has(u.keywords, KW.Dragon);
    const before = u.health;
    u.health = Math.max(warded ? 1 : 0, u.health - left);
    const lost = before - u.health;
    if (lost > 0) {
      this.unitDamage.set(u.uid, (this.unitDamage.get(u.uid) ?? 0) + lost);
      this.emit({ t: 'unitDamaged', uid: u.uid, source, amount: lost });
    }
    if (u.health <= 0) this.unitDestroyed(slot, source);
  }

  /** A summon fell to damage or HP loss. */
  private unitDestroyed(slot: number, source: number) {
    const u = this.s.units[slot];
    if (!u) return;
    if (u.unitId === 'winged_kuriboh') { this.s.noDamage = true; this.emit({ t: 'attackCancelled', uid: u.uid, source }); }
    this.removeUnit(slot);
  }

  private noteDuelDamage(e: EnemyState, amount: number) {
    const o = this.opp;
    if (!o || amount <= 0) return;
    if (e.duelist) o.damageTaken += amount;
    else o.unitDamage.set(e.uid, (o.unitDamage.get(e.uid) ?? 0) + amount);
  }

  /** Draw, then play cards, then let the duelist's monsters attack. */
  private oppTakeTurn() {
    const o = this.opp;
    const s = this.s;
    if (!o) return;
    let highest = o.damageTaken;
    for (const n of o.unitDamage.values()) if (n > highest) highest = n;
    o.lastDamageTaken = highest;
    o.damageTaken = 0;
    o.unitDamage.clear();
    for (const e of s.enemies) if (e.health > 0 && e.block) {
      e.block = 0;
      this.emit({ t: 'enemyBlock', uid: e.uid, value: 0 });
    }
    const yugi = s.enemies.find((e) => e.duelist);
    if (yugi && o.startBlock > 0) {
      yugi.block += o.startBlock;
      this.emit({ t: 'enemyBlock', uid: yugi.uid, value: yugi.block });
    }
    o.energy = o.energyPerTurn;
    this.oppDraw(1);
    this.emit({ t: 'oppTurn' });
    for (let guard = 0; guard < 12 && s.phase === 'player'; guard++) {
      const pick = this.bestOppPlay();
      if (!pick) break;
      this.oppPlay(pick);
    }
    if (this.choice) this.passChoice();
    for (const e of s.enemies) {
      if (s.phase !== 'player') return;
      if (e.health <= 0 || e.duelist || !e.unitId) continue;
      this.enemyAct(e);
    }
  }

  private oppDraw(n: number) {
    const o = this.opp;
    if (!o) return;
    for (let i = 0; i < n; i++) {
      if (o.hand.length >= MAX_HAND) return;
      if (!o.draw.length) {
        if (!o.discard.length) return;
        o.draw.push(...o.discard);
        o.discard.length = 0;
        this.rng.shuffle(o.draw);
      }
      const ci = o.draw.pop()!;
      o.hand.push(ci);
    }
  }

  private oppMonsters(): EnemyState[] {
    return this.s.enemies.filter((e) => e.health > 0 && !!e.unitId);
  }

  private oppHas(id: string): boolean {
    return this.oppMonsters().some((e) => e.unitId === id);
  }

  private oppFxOk(fx: EffectSpec): boolean {
    if (fx.ifUnit && !this.oppHas(fx.ifUnit)) return false;
    if (fx.unlessUnit && this.oppHas(fx.unlessUnit)) return false;
    if (fx.ifUnits && !fx.ifUnits.every((id) => this.oppHas(id))) return false;
    if (fx.unlessUnits && fx.unlessUnits.every((id) => this.oppHas(id))) return false;
    if (fx.minCount && this.oppMonsters().filter((e) => e.unitId === fx.unitId).length < fx.minCount) return false;
    return true;
  }

  private oppBothMagicians(fx: EffectSpec): boolean {
    if (!fx.altUnitId || !fx.unitId) return false;
    return this.oppHas(fx.unitId) && this.oppHas(fx.altUnitId);
  }

  /** Highest-scoring card Yugi can pay for, and who a single-target hit should land on. */
  private bestOppPlay(): { index: number; aim: { player: boolean; slot?: number } } | null {
    const o = this.opp;
    if (!o) return null;
    let best = 0;
    let index = -1;
    for (let i = 0; i < o.hand.length; i++) {
      const d = this.cardDef(o.hand[i]);
      if (d.cost > o.energy) continue;
      const summon = d.effects.find((e) => e.kind === 'summon');
      let score = 0;
      if (summon) {
        if (!summon.altUnitId && this.content.unit(summon.unitId ?? '').attack <= 0) continue;
        const both = this.oppBothMagicians(summon);
        const room = this.oppMonsters().length < MAX_UNITS;
        if (!both && !room) continue;
        score = both ? 15 : 100;
      }
      let gated = false;
      for (const fx of d.effects) {
        if (fx.kind === 'summon') continue;
        if (!this.oppFxOk(fx)) continue;
        if (fx.minCount) gated = true;
        if (fx.kind === 'damage' || fx.kind === 'damageTurns') score += 40 + fx.amount;
        else if (fx.kind === 'lastDamage' && o.lastDamageTaken > 0) score += 40 + o.lastDamageTaken;
        else if (fx.kind === 'reflect' && this.oppReflectAmount(fx) > 0) score += 40 + this.oppReflectAmount(fx);
        else if (fx.kind === 'block' || fx.kind === 'blockTurns') score += 10 + fx.amount;
        else if (fx.kind === 'startBlock') score += 12;
        else if (fx.kind === 'draw' && (o.draw.length || o.discard.length) && o.hand.length < MAX_HAND) score += 25;
        else if (fx.kind === 'weaken' || fx.kind === 'dispel') score += 8;
      }
      if (d.effects.some((e) => e.minCount) && !gated && !summon) continue;
      if (score > best) { best = score; index = i; }
    }
    if (index < 0) return null;
    const d = this.cardDef(o.hand[index]);
    const hit = d.effects.find((e) => this.oppFxOk(e) && (e.kind === 'damage' || e.kind === 'lastDamage' || e.kind === 'damageTurns' || e.kind === 'reflect'));
    const amount = !hit ? 0 : hit.kind === 'lastDamage' ? o.lastDamageTaken : hit.kind === 'reflect' ? this.oppReflectAmount(hit) : hit.amount;
    return { index, aim: this.oppAim(amount) };
  }

  /** Magic Cylinder for the duelist: the player's side has no intents, so it reads the strongest summon's attack. */
  private oppReflectAmount(fx: EffectSpec): number {
    const strongest = Math.max(0, ...this.s.units.map((u) => u?.attack ?? 0));
    return fx.amount > 0 ? Math.min(fx.amount, strongest) : strongest;
  }

  /** Kill a summon that would fall, otherwise hit the player. */
  private oppAim(amount: number): { player: boolean; slot?: number } {
    if (amount > 0) {
      for (let slot = 0; slot < MAX_UNITS; slot++) {
        const u = this.s.units[slot];
        if (!u) continue;
        if (u.health + (u.block ?? 0) <= amount) return { player: false, slot };
      }
    }
    return { player: true };
  }

  private oppPlay(pick: { index: number; aim: { player: boolean; slot?: number } }) {
    const o = this.opp;
    if (!o) return;
    const ci = o.hand[pick.index];
    const d = this.cardDef(ci);
    o.hand.splice(pick.index, 1);
    o.energy -= d.cost;
    const yugi = this.s.enemies.find((e) => e.duelist);
    this.emit({ t: 'oppPlayed', uid: yugi?.uid ?? 0, cardId: d.id });
    for (const fx of d.effects) {
      if (!this.oppFxOk(fx)) continue;
      this.oppResolve(fx, pick.aim);
      if (this.s.phase !== 'player') break;
    }
    if (d.exhaust) o.exhausted.push(ci);
    else o.discard.push(ci);
  }

  private oppResolve(fx: EffectSpec, aim: { player: boolean; slot?: number }) {
    const o = this.opp;
    const s = this.s;
    if (!o) return;
    const yugi = s.enemies.find((e) => e.duelist);
    const source = yugi?.uid ?? 0;
    const hit = (target: { player: boolean; slot?: number }, amount: number) => {
      if (amount <= 0) return;
      if (target.player) { if (yugi) this.hitPlayerSide(yugi, amount); }
      else if (target.slot !== undefined && s.units[target.slot]) this.damageUnit(target.slot, amount, source);
    };
    const group = (): { player: boolean; slot?: number }[] => {
      const all: { player: boolean; slot?: number }[] = [];
      for (let slot = 0; slot < MAX_UNITS; slot++) if (s.units[slot]) all.push({ player: false, slot });
      all.push({ player: true });
      return all;
    };
    switch (fx.kind) {
      case 'damage': case 'damageTurns': case 'lastDamage': {
        const amount = fx.kind === 'lastDamage' ? o.lastDamageTaken : fx.amount;
        const rule = fx.target ?? 'single';
        const list = rule === 'all' ? group()
          : rule === 'other' ? group().filter((t) => t.player !== aim.player || t.slot !== aim.slot)
          : rule === 'random' ? [this.rng.pick(group())]
          : [aim];
        for (const t of list) hit(t, amount);
        break;
      }
      case 'block': case 'blockTurns':
        if (yugi) { yugi.block += fx.amount; this.emit({ t: 'enemyBlock', uid: yugi.uid, value: yugi.block }); }
        break;
      case 'startBlock': o.startBlock += fx.amount; break;
      case 'blockUnits':
        for (const e of this.oppMonsters()) if ((!fx.unitId || e.unitId === fx.unitId) && (!fx.keyword || (e.keywords & fx.keyword))) {
          e.block += fx.amount;
          this.emit({ t: 'enemyBlock', uid: e.uid, value: e.block });
        }
        break;
      case 'reflect': hit(aim, this.oppReflectAmount(fx)); break;
      case 'draw': this.oppDraw(fx.amount); break;
      case 'weaken':
        for (const e of this.oppMonsters()) { e.weak += fx.amount; this.emit({ t: 'enemyWeakened', uid: e.uid, weak: e.weak }); }
        break;
      case 'dispel':
        for (const e of this.oppMonsters()) {
          e.strength = 0; e.charged = false;
          this.emit({ t: 'enemyDispelled', uid: e.uid });
        }
        break;
      case 'summon': {
        let id = fx.unitId ?? '';
        if (fx.altUnitId && this.oppHas(id)) id = fx.altUnitId;
        if (this.oppBothMagicians(fx)) {
          for (const e of this.oppMonsters()) if (e.unitId === fx.unitId || e.unitId === fx.altUnitId) {
            e.block += fx.amount;
            this.emit({ t: 'enemyBlock', uid: e.uid, value: e.block });
          }
          break;
        }
        if (!id || this.oppMonsters().length >= MAX_UNITS) break;
        if (id !== 'blue_eyes' && this.oppHas(id)) break;
        if (id === 'blue_eyes' && this.oppMonsters().filter((e) => e.unitId === 'blue_eyes').length >= 3) break;
        const d = this.content.unit(id);
        const monster: EnemyState = {
          uid: s.nextUid++, enemyId: id, health: d.health, maxHealth: d.health, block: 0,
          strength: 0, weak: 0, charged: false, stunned: false, keywords: d.keywords, cursor: 0,
          intent: { kind: 'attack', amount: d.attack },
          unitId: id, art: d.art, name: d.name,
        };
        const at = s.enemies.findIndex((e) => e.duelist);
        s.enemies.splice(at < 0 ? s.enemies.length : at, 0, monster);
        this.emit({ t: 'enemySummoned', uid: monster.uid });
        this.emit({ t: 'intentSet', uid: monster.uid });
        break;
      }
      default: break;
    }
  }

  private rollIntent(e: EnemyState) {
    if (e.duelist || e.unitId) return;
    const d = this.content.enemy(e.enemyId);
    let spec: IntentSpec;
    if (d.mode === 'cycle') { spec = d.intents[e.cursor % d.intents.length]; e.cursor++; }
    else {
      const w = d.intents.map((i) => i.weight ?? 1);
      let pick: IntentSpec; let guard = 0;
      do { pick = d.intents[this.rng.weightedIndex(w)]; }
      while (e.intent && pick.kind === e.intent.kind && d.intents.length > 1 && this.rng.chance(0.5) && ++guard < 4);
      spec = pick;
    }
    e.intent = { ...spec };
    if (e.intent.kind === 'hunt') e.intent.amount = this.rng.range(8, 13);
    if (e.intent.kind === 'sweep') {
      const pct = this.rng.range(50, 61);
      e.intent.amount = Math.max(1, Math.round(spec.amount * pct / 100));
    }
    this.emit({ t: 'intentSet', uid: e.uid });
  }
}
