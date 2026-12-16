import { CardDef, CharacterDef, EffectSpec, EncounterDef, EnemyDef, KW, Rarity, UnitDef, CardType } from './defs';

/** All content lookups. Original names and rules; sprite sets are placeholders. */
export class Content {
  cards = new Map<string, CardDef>();
  units = new Map<string, UnitDef>();
  enemies = new Map<string, EnemyDef>();
  encounters: EncounterDef[] = [];
  starterDeck: string[] = [];
  characters: CharacterDef[] = [];
  character(id: string): CharacterDef { return this.characters.find((c) => c.id === id) ?? this.characters[0]; }

  card(id: string): CardDef { const c = this.cards.get(id); if (!c) throw new Error('card ' + id); return c; }
  unit(id: string): UnitDef { const u = this.units.get(id); if (!u) throw new Error('unit ' + id); return u; }
  enemy(id: string): EnemyDef { const e = this.enemies.get(id); if (!e) throw new Error('enemy ' + id); return e; }
  rewardPool(r: Rarity, characterId?: string): CardDef[] {
    const pool = [...this.cards.values()].filter((c) => c.rarity === r);
    // Rare rolls stay rare. Character cards join the common and uncommon offers.
    if (r === 'rare' || !characterId) return pool;
    const extra = this.characters.find((ch) => ch.id === characterId)?.rewardCards ?? [];
    for (const id of extra) {
      const card = this.cards.get(id);
      if (card && !pool.some((c) => c.id === card.id)) pool.push(card);
    }
    return pool;
  }

  validate(): string[] {
    const errs: string[] = [];
    for (const c of this.cards.values()) {
      if (!c.effects.length) errs.push(`card ${c.id} has no effects`);
      for (const e of c.effects) {
        if (e.kind === 'summon' && !this.units.has(e.unitId ?? '')) errs.push(`card ${c.id} summons unknown ${e.unitId}`);
        if (e.altUnitId && !this.units.has(e.altUnitId)) errs.push(`card ${c.id} summons unknown ${e.altUnitId}`);
      }
    }
    for (const e of this.enemies.values()) if (!e.intents.length) errs.push(`enemy ${e.id} has no intents`);
    for (const enc of this.encounters) for (const id of enc.enemies) if (!this.enemies.has(id)) errs.push(`encounter ${enc.id} unknown ${id}`);
    for (const id of this.starterDeck) if (!this.cards.has(id)) errs.push(`starter unknown ${id}`);
    for (const ch of this.characters) for (const id of ch.starterDeck) if (!this.cards.has(id)) errs.push(`${ch.id} starter unknown ${id}`);
    for (const t of ['normal', 'elite', 'boss']) if (!this.encounters.some((e) => e.tier === t)) errs.push(`no ${t} encounter`);
    return errs;
  }
}

const dmg = (n: number, target: 'single' | 'all' = 'single', repeat = 1): EffectSpec => ({ kind: 'damage', amount: n, target, repeat });
const block = (n: number): EffectSpec => ({ kind: 'block', amount: n });
const summon = (unitId: string): EffectSpec => ({ kind: 'summon', amount: 0, unitId });
const card = (id: string, name: string, cost: number, type: CardType, rarity: Rarity, text: string, ...effects: EffectSpec[]): CardDef =>
  ({ id, name, cost, type, rarity, text, effects });

export function defaultContent(): Content {
  const c = new Content();
  const units: UnitDef[] = [
    { id: 'sigil_wisp', name: 'Sigil Wisp', attack: 2, health: 10, keywords: KW.Ranged, art: 'wisp' },
    { id: 'rune_sentinel', name: 'Rune Sentinel', attack: 2, health: 10, keywords: KW.Guard, art: 'sentinel' },
    { id: 'ember_drake', name: 'Ember Drake', attack: 2, health: 10, keywords: KW.Flying, art: 'drake' },
    { id: 'pale_wyrm', name: 'Pale Wyrm', attack: 2, health: 10, keywords: KW.Flying | KW.Pierce, art: 'white_dragon' },
    { id: 'fuzzling', name: 'Fuzzling', attack: 2, health: 10, keywords: KW.Guard, art: 'fuzzling' },
    { id: 'twin_familiar', name: 'Twin Familiar', attack: 2, health: 10, keywords: KW.Echo, art: 'familiar' },
    { id: 'dark_magician', name: 'Dark Magician', attack: 2, health: 10, keywords: KW.Mage, art: 'dark_mage' },
    { id: 'dark_magician_girl', name: 'Dark Magician Girl', attack: 2, health: 10, keywords: KW.Mage, art: 'magician_girl' },
    { id: 'blue_eyes', name: 'Blue-Eyes White Dragon', attack: 5, health: 10, keywords: KW.Dragon, art: 'white_dragon', scale: 1.55 },
    { id: 'maiden', name: 'Maiden with Eyes of Blue', attack: 2, health: 10, keywords: 0, art: 'maiden' },
    { id: 'azure_eyes', name: 'Azure-Eyes Silver Dragon', attack: 2, health: 10, keywords: KW.Dragon, art: 'white_dragon' },
  ];
  units.forEach((u) => c.units.set(u.id, u));

  const cards: CardDef[] = [
    card('strike', 'Staff Strike', 1, 'spell', 'starter', 'Deal 6 damage.', dmg(6)),
    card('ward', 'Ward', 1, 'spell', 'starter', 'Gain 5 Block.', block(5)),
    card('dark_bolt', 'Umbral Bolt', 2, 'spell', 'common', 'Deal 11 damage.', dmg(11)),
    card('twin_needles', 'Twin Needles', 1, 'spell', 'common', 'Deal 3 damage twice.', dmg(3, 'single', 2)),
    card('eclipse_wave', 'Eclipse Wave', 2, 'spell', 'uncommon', 'Deal 6 damage to ALL enemies.', dmg(6, 'all')),
    card('rally', 'Rally Sigil', 1, 'spell', 'common', 'Your units gain +2 attack.', { kind: 'buffUnits', amount: 2 }),
    card('mend', 'Mending Circle', 1, 'spell', 'common', 'Heal your units 5. Gain 3 Block.', { kind: 'healUnits', amount: 5 }, block(3)),
    card('hex', 'Hex', 1, 'spell', 'uncommon', 'Enemy deals 6 less damage on its next attack. Draw 1.',
      { kind: 'weaken', amount: 6, target: 'single' }, { kind: 'draw', amount: 1 }),
    { ...card('surge', 'Aether Surge', 0, 'spell', 'rare', 'Gain 2 energy. Draw 1. Exhaust.', { kind: 'energy', amount: 2 }, { kind: 'draw', amount: 1 }), exhaust: true },
    card('starburst', 'Starburst', 1, 'spell', 'common', 'Deal 4 damage to ALL enemies.', dmg(4, 'all')),
    card('heart_ward', 'Heart Ward', 1, 'spell', 'common', 'Gain 4 Block. Heal 2.', block(4), { kind: 'healPlayer', amount: 2 }),
    card('pillar', 'Pillar of Light', 2, 'spell', 'uncommon', 'Deal 13 damage.', dmg(13)),
    card('claw', 'Rending Claw', 1, 'spell', 'starter', 'Deal 7 damage.', dmg(7)),
    { ...card('scale_guard', 'Scale Guard', 1, 'spell', 'starter', 'Gain 5 Block. If Blue-Eyes is on the field, each Blue-Eyes gains 5 Block.',
      block(5), { kind: 'blockUnits', amount: 5, unitId: 'blue_eyes', ifUnit: 'blue_eyes' }), tags: ['dragon'] },
    { ...card('frost_breath', 'Frost Breath', 2, 'spell', 'starter', 'Unleash freezing dragon breath. Deal 5 damage to ALL enemies and reduce their next attack damage by 3. If Blue-Eyes is on the field, reduce their attack by an additional 3.',
      dmg(5, 'all'), { kind: 'weaken', amount: 3, target: 'all' }, { kind: 'weaken', amount: 3, target: 'all', ifUnit: 'blue_eyes' }), tags: ['dragon'] },
    { ...card('roar', 'Rallying Roar', 1, 'spell', 'starter', 'Blue-Eyes summons gain +3 attack this turn. Gain 3 Block.',
      { kind: 'buffUnits', amount: 3, temporary: true, unitId: 'blue_eyes' }, block(3)), tags: ['dragon'] },
    { ...card('blue_eyes', 'Blue-Eyes White Dragon', 3, 'summon', 'starter', 'Summon Blue-Eyes White Dragon. Up to 3 Blue-Eyes can be on the field. If you summon another, heal your lowest summon instead. Exhaust.',
      summon('blue_eyes')), exhaust: true, tags: ['dragon'] },
    { ...card('burst_stream', 'Burst Stream of Destruction', 3, 'spell', 'starter', 'Requires 1 Blue-Eyes. Deal 10 damage to ALL enemies. Blue-Eyes cannot attack this turn.',
      { kind: 'damage', amount: 10, target: 'all', unitId: 'blue_eyes', minCount: 1, fixed: true }, { kind: 'skipAttack', amount: 0, unitId: 'blue_eyes' }), tags: ['dragon'] },
    card('maiden', 'Maiden with Eyes of Blue', 1, 'summon', 'starter', 'Summon Maiden. Gain 5 Block. While Maiden is on the field, each Blue-Eyes you summon grants 3 Block. You may discard 2 cards to Summon 1 Blue-Eyes.',
      summon('maiden'), block(5), { kind: 'mayDiscardSummon', amount: 2, unitId: 'blue_eyes' }),
    { ...card('white_stone', 'The White Stone of Ancients', 1, 'summon', 'starter', 'Search the top 3 cards of your Deck. Add 1 Dragon card to your hand. Shuffle the remaining cards back into your Deck. If this card is discarded from your hand by an effect, Summon 1 Blue-Eyes next turn.',
      { kind: 'dig', amount: 3, tag: 'dragon' }), tags: ['dragon'] },
    { ...card('azure_eyes', 'Azure-Eyes Silver Dragon', 2, 'summon', 'starter', 'Sacrifice 1 Blue-Eyes. Summon Azure-Eyes. Gain 6 Block. Your summons gain 6 Block. Dragons cannot be destroyed by enemy card effects until your next turn.',
      { kind: 'sacrifice', amount: 1, unitId: 'blue_eyes', minCount: 1 }, summon('azure_eyes'), block(6), { kind: 'blockUnits', amount: 6 }), tags: ['dragon'] },
    { ...card('ultimate_fusion', 'Ultimate Fusion', 3, 'spell', 'starter', 'Requires 3 Blue-Eyes. Deal 15 damage to ALL enemies.',
      { kind: 'damage', amount: 15, target: 'all', unitId: 'blue_eyes', minCount: 3, fixed: true }), tags: ['dragon'] },
    { ...card('dragon_shrine', 'Dragon Shrine', 1, 'spell', 'starter', 'Discard 1 card. Look at the top 3 cards of your Deck. Add 1 Dragon card to your hand. Shuffle the rest back.',
      { kind: 'discardForDig', amount: 3, tag: 'dragon' }), tags: ['dragon'] },
    card('summon_wisp', 'Call Sigil Wisp', 1, 'summon', 'starter', 'Summon a 2/10 Ranged Wisp.', summon('sigil_wisp')),
    card('summon_fuzzling', 'Call Fuzzling', 1, 'summon', 'common', 'Summon a 2/10 Guard Fuzzling.', summon('fuzzling')),
    card('summon_sentinel', 'Raise Sentinel', 2, 'summon', 'common', 'Summon a 2/10 Guard Sentinel.', summon('rune_sentinel')),
    card('summon_drake', 'Kindle Drake', 2, 'summon', 'common', 'Summon a 2/10 Flying Drake.', summon('ember_drake')),
    card('summon_familiar', 'Bind Twin Familiar', 2, 'summon', 'uncommon', 'Summon a 2/10 Echo Familiar.', summon('twin_familiar')),
    card('summon_wyrm', 'Ascend: Pale Wyrm', 3, 'summon', 'rare', 'Summon a 2/10 Flying, Pierce Wyrm.', summon('pale_wyrm')),
    card('dark_magical_circle', 'Dark Magical Circle', 1, 'spell', 'starter', 'Draw 1 card.', { kind: 'draw', amount: 1 }),
    card('swords_of_revealing_light', 'Swords of Revealing Light', 1, 'spell', 'starter', 'Gain 5 Block for 3 turns.',
      { kind: 'blockTurns', amount: 5, turns: 3 }),
    card('dark_burn', 'Dark Burn', 4, 'spell', 'starter', 'Deal 5 damage for 3 turns.',
      { kind: 'damageTurns', amount: 5, target: 'single', turns: 3 }),
    { ...card('dark_magic_attack', 'Dark Magic Attack', 3, 'spell', 'starter', 'Deal 5 damage. If Dark Magician is in play, deal 10. If Dark Magician and Dark Magician Girl are both in play, deal 20.',
      dmg(5),
      { kind: 'damage', amount: 5, target: 'single', ifUnit: 'dark_magician' },
      { kind: 'damage', amount: 10, target: 'single', ifUnits: ['dark_magician', 'dark_magician_girl'] }), tags: ['dark-magician'] },
    { ...card('magicians_navigation', "Magician's Navigation", 2, 'spell', 'starter', 'Summon 1 Dark Magician or Dark Magician Girl. If both are already out, heal your lowest summon instead.',
      { kind: 'summon', amount: 0, unitId: 'dark_magician', altUnitId: 'dark_magician_girl' }), tags: ['dark-magician'] },
    { ...card('eternal_soul', 'Eternal Soul', 1, 'spell', 'starter', 'Gain 4 Block now and at each turn start.',
      block(4), { kind: 'startBlock', amount: 4 }), tags: ['dark-magician'] },
    card('magicians_rod', "Magician's Rod", 1, 'spell', 'starter', 'Search the top 3 cards of your Deck. Add 1 Dark Magician card to your hand. Shuffle the rest back. Gain 2 Block.',
      { kind: 'dig', amount: 3, tag: 'dark-magician' }, block(2)),
    { ...card('thousand_knives', 'Thousand Knives', 2, 'spell', 'starter', 'Deal 5 damage. If Dark Magician is in play, deal 10 to that enemy and 5 to every other enemy.',
      { kind: 'damage', amount: 5, target: 'single', unlessUnit: 'dark_magician' },
      { kind: 'damage', amount: 10, target: 'single', ifUnit: 'dark_magician' },
      { kind: 'damage', amount: 5, target: 'other', ifUnit: 'dark_magician' }), tags: ['dark-magician'] },
    card('magic_cylinder', 'Magic Cylinder', 2, 'trap', 'starter', 'Deal the most damage you or one summon took last turn. Gain 5 Block.',
      { kind: 'lastDamage', amount: 0, target: 'single' }, block(5)),
    card('dark_hole', 'Dark Hole', 3, 'spell', 'starter', 'Enemies deal 5 less damage. Remove all enemy buffs and deal 5 damage to ALL enemies.',
      { kind: 'weaken', amount: 5, target: 'all' },
      { kind: 'dispel', amount: 0, target: 'all' },
      dmg(5, 'all')),
  ];
  cards.forEach((x) => c.cards.set(x.id, x));

  const enemies: EnemyDef[] = [
    { id: 'hollow_imp', name: 'Hollow Imp', maxHealth: 20, tier: 'normal', keywords: 0, mode: 'cycle', art: 'imp',
      intents: [{ kind: 'attack', amount: 6 }, { kind: 'block', amount: 5 }, { kind: 'attack', amount: 8 }] },
    { id: 'cinder_hound', name: 'Cinder Hound', maxHealth: 26, tier: 'normal', keywords: 0, mode: 'weighted', art: 'hound',
      intents: [{ kind: 'attack', amount: 3, hits: 2, weight: 3 }, { kind: 'attackUnits', amount: 4, weight: 2 }, { kind: 'buff', amount: 2, weight: 1 }] },
    { id: 'shade_archer', name: 'Shade Archer', maxHealth: 16, tier: 'normal', keywords: KW.Flying, mode: 'cycle', art: 'archer',
      intents: [{ kind: 'charge', amount: 0 }, { kind: 'attack', amount: 7 }] },
    { id: 'grave_knight', name: 'Grave Knight', maxHealth: 62, tier: 'elite', keywords: 0, mode: 'cycle', art: 'knight',
      intents: [{ kind: 'block', amount: 10 }, { kind: 'attack', amount: 12 }, { kind: 'attackUnits', amount: 6 }, { kind: 'buff', amount: 3 }] },
    { id: 'storm_tyrant', name: 'Storm Tyrant', maxHealth: 150, tier: 'boss', keywords: KW.Flying, mode: 'cycle', art: 'tyrant',
      intents: [{ kind: 'buff', amount: 3 }, { kind: 'attack', amount: 6, hits: 3 }, { kind: 'attackUnits', amount: 8 },
        { kind: 'block', amount: 15 }, { kind: 'charge', amount: 0 }, { kind: 'attack', amount: 16 }] },
  ];
  enemies.forEach((e) => c.enemies.set(e.id, e));

  c.encounters = [
    // The first row is a single enemy. Later duels on this map pick 1–3 at random. Elites and the boss stay alone.
    { id: 'imp_single', tier: 'normal', minFloor: 0, enemies: ['hollow_imp'] },
    { id: 'hound_single', tier: 'normal', minFloor: 0, enemies: ['cinder_hound'] },
    { id: 'imp_archer', tier: 'normal', minFloor: 1, enemies: ['hollow_imp', 'shade_archer'] },
    { id: 'imp_pack', tier: 'normal', minFloor: 1, enemies: ['hollow_imp', 'hollow_imp', 'shade_archer'] },
    { id: 'knight', tier: 'elite', minFloor: 0, enemies: ['grave_knight'] },
    { id: 'tyrant', tier: 'boss', minFloor: 0, enemies: ['storm_tyrant'] },
  ];
  c.starterDeck = ['strike', 'strike', 'strike', 'strike', 'ward', 'ward', 'ward', 'ward', 'summon_wisp', 'dark_bolt'];
  c.characters = [
    { id: 'yugi', name: 'Yugi', title: 'King of Games', art: 'yugi', maxHp: 60, energy: 4,
      starterDeck: ['eternal_soul', 'eternal_soul', 'magic_cylinder', 'magic_cylinder', 'magicians_navigation', 'magicians_navigation', 'dark_magical_circle', 'dark_magical_circle', 'thousand_knives', 'thousand_knives'],
      rewardCards: ['dark_magical_circle', 'swords_of_revealing_light', 'dark_burn', 'dark_magic_attack', 'magicians_navigation', 'eternal_soul', 'magicians_rod', 'thousand_knives', 'magic_cylinder', 'dark_hole'],
      blurb: 'A Dark Magician deck with 4 energy. Summon Dark Magician, then Dark Magician Girl. Your spells hit harder once both magicians are in play.',
      description: [
        ['A ', { text: 'Dark Magician', bold: true }, ' deck with ', { text: '4 energy', bold: true }, '.'],
        ['Summon ', { text: 'Dark Magician', bold: true }, ', then ', { text: 'Dark Magician Girl', bold: true }, '. Your spells hit harder once both magicians are in play.'],
      ] },
    { id: 'kiba', name: 'Kaiba', title: 'Blue-Eyes Duelist', art: 'kiba', maxHp: 75,
      starterDeck: ['maiden', 'maiden', 'blue_eyes', 'blue_eyes', 'dragon_shrine', 'dragon_shrine', 'white_stone', 'white_stone', 'scale_guard', 'scale_guard'],
      rewardCards: ['maiden', 'blue_eyes', 'dragon_shrine', 'white_stone', 'scale_guard', 'burst_stream', 'frost_breath', 'roar', 'azure_eyes', 'ultimate_fusion'],
      blurb: 'A Blue-Eyes deck with 75 HP. Summon Blue-Eyes White Dragon. Up to 3 can be on the field.',
      description: [
        ['A ', { text: 'Blue-Eyes', bold: true }, ' deck with ', { text: '75 HP', bold: true }, '.'],
        ['Summon ', { text: 'Blue-Eyes White Dragon', bold: true }, '. Up to 3 can be on the field.'],
      ] },
  ];
  return c;
}
