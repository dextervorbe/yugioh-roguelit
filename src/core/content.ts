import { CardDef, CharacterDef, EffectSpec, EncounterDef, EnemyDef, KW, Rarity, UnitDef, CardType } from './defs';

/** All content lookups. Original names and rules; sprite sets are placeholders. */
export class Content {
  cards = new Map<string, CardDef>();
  units = new Map<string, UnitDef>();
  enemies = new Map<string, EnemyDef>();
  encounters: EncounterDef[] = [];
  characters: CharacterDef[] = [];
  character(id: string): CharacterDef { return this.characters.find((c) => c.id === id) ?? this.characters[0]; }

  card(id: string): CardDef { const c = this.cards.get(id); if (!c) throw new Error('card ' + id); return c; }
  unit(id: string): UnitDef { const u = this.units.get(id); if (!u) throw new Error('unit ' + id); return u; }
  enemy(id: string): EnemyDef { const e = this.enemies.get(id); if (!e) throw new Error('enemy ' + id); return e; }
  /** This duelist's own reward cards of one rarity. Starter-rarity cards on the list count as common. Any rarity when r is omitted. */
  classPool(characterId: string, r?: Rarity): CardDef[] {
    const ids = this.characters.find((ch) => ch.id === characterId)?.rewardCards ?? [];
    return ids.map((id) => this.cards.get(id)).filter((c): c is CardDef => !!c && (!r || (c.rarity === 'starter' ? 'common' : c.rarity) === r));
  }

  /** Shared generic cards of one rarity, or of any rarity when r is omitted. */
  genericPool(r?: Rarity): CardDef[] {
    return [...this.cards.values()].filter((c) => c.generic && (!r || c.rarity === r));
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
    { id: 'dark_magician', name: 'Dark Magician', attack: 2, health: 10, keywords: KW.Mage, art: 'dark_mage' },
    { id: 'dark_magician_girl', name: 'Dark Magician Girl', attack: 2, health: 8, keywords: KW.Mage, art: 'magician_girl' },
    { id: 'blue_eyes', name: 'Blue-Eyes White Dragon', attack: 5, health: 10, keywords: KW.Dragon, art: 'white_dragon', scale: 1.55 },
    { id: 'maiden', name: 'Maiden with Eyes of Blue', attack: 2, health: 8, keywords: KW.Mage, art: 'maiden' },
    { id: 'ultimate_dragon', name: 'Blue-Eyes Ultimate Dragon', attack: 15, health: 30, keywords: KW.Dragon, art: 'ultimate_dragon', scale: 1.25 },
    { id: 'kuriboh', name: 'Kuriboh', attack: 0, health: 1, keywords: 0, art: 'fuzzling', scale: 0.8, neverAttacks: true },
    { id: 'sheep', name: 'Sheep Token', attack: 0, health: 4, keywords: 0, art: 'sheep', neverAttacks: true, token: true },
    { id: 'winged_kuriboh', name: 'Winged Kuriboh', attack: 0, health: 1, keywords: 0, art: 'fuzzling', scale: 0.8 },
    { id: 'azure_eyes', name: 'Azure-Eyes Silver Dragon', attack: 3, health: 12, keywords: KW.Dragon, art: 'azure_eyes' },
  ];
  units.forEach((u) => c.units.set(u.id, u));

  const cards: CardDef[] = [
    { ...card('scale_guard', 'Scale Guard', 1, 'spell', 'starter', 'Gain 5 Block. All your Dragons gain 4 Block.',
      block(5), { kind: 'blockUnits', amount: 4, keyword: KW.Dragon }), tags: ['dragon'] },
    { ...card('frost_breath', 'Frost Breath', 2, 'spell', 'uncommon', 'Deal 5 damage to all enemies. Reduce their next attack by 3 (6 if you discarded this turn).',
      dmg(5, 'all'), { kind: 'weaken', amount: 3, target: 'all' }, { kind: 'weaken', amount: 3, target: 'all', ifDiscarded: true }), tags: ['dragon'] },
    { ...card('roar', 'Rallying Roar', 1, 'spell', 'starter', 'Blue-Eyes summons gain +3 attack this turn. Gain 3 Block.',
      { kind: 'buffUnits', amount: 3, temporary: true, unitId: 'blue_eyes' }, block(3)), tags: ['dragon'] },
    { ...card('blue_eyes', 'Blue-Eyes White Dragon', 3, 'summon', 'starter', 'Summon Blue-Eyes White Dragon (5/10). Costs 1 less if you discarded this turn. Exhaust. If 3 Blue-Eyes are out, all Blue-Eyes heal 5 instead.',
      summon('blue_eyes')), exhaust: true, tags: ['dragon'] },
    { ...card('burst_stream', 'Burst Stream of Destruction', 2, 'spell', 'uncommon', 'Requires a Blue-Eyes. Deal 4 damage to all enemies per Blue-Eyes on the field.',
      { kind: 'damage', amount: 4, target: 'all', unitId: 'blue_eyes', minCount: 1, perUnit: true, fixed: true }), tags: ['dragon'] },
    card('maiden', 'Maiden with Eyes of Blue', 1, 'mage', 'starter', 'Summon Maiden (2/8). While she is out, whenever you summon a Blue-Eyes, gain 4 Block.',
      summon('maiden')),
    { ...card('white_stone', 'The White Stone of Ancients', 1, 'spell', 'starter', 'Gain 4 Block. Discarded: your next Blue-Eyes this combat costs 0.',
      block(4)), tags: ['dragon'] },
    { ...card('azure_eyes', 'Azure-Eyes Silver Dragon', 2, 'summon', 'uncommon', 'Sacrifice a Blue-Eyes or Maiden. Summon Azure-Eyes (3/12). At the start of your turn, all your summons gain 4 Block.',
      { kind: 'sacrifice', amount: 1, unitIds: ['maiden', 'blue_eyes'] }, summon('azure_eyes')), tags: ['dragon'] },
    { ...card('ultimate_fusion', 'Ultimate Fusion', 3, 'spell', 'rare', 'Requires 3 Blue-Eyes. Sacrifice them. Summon Blue-Eyes Ultimate Dragon (15/30). Exhaust.',
      { kind: 'sacrifice', amount: 3, unitId: 'blue_eyes', minCount: 3 }, summon('ultimate_dragon')), exhaust: true, tags: ['dragon'] },
    { ...card('dragon_shrine', 'Dragon Shrine', 1, 'spell', 'starter', 'Discard 1 card. Look at the top 3 cards, add 1 Dragon to your hand, put the rest on the bottom.',
      { kind: 'discardForDig', amount: 3, tag: 'dragon' }), tags: ['dragon'] },
    { ...card('melody_dragon', 'Melody of Awakening Dragon', 1, 'spell', 'rare', 'Discard 1 card. Add up to 2 Dragon cards from your draw pile to your hand.',
      { kind: 'discardForSearch', amount: 2, tag: 'dragon' }), tags: ['dragon'] },
    { ...card('roar_blue_eyed', 'Roar of the Blue-Eyed Dragons', 2, 'power', 'rare', 'Whenever you discard a card, deal 3 damage to a random enemy.',
      { kind: 'discardDamage', amount: 3 }), tags: ['dragon'] },
    { ...card('silvers_cry', "Silver's Cry", 1, 'spell', 'uncommon', 'Return a Blue-Eyes destroyed this combat (at 5 HP), or summon one from a Blue-Eyes card in your discard pile. Exhaust.',
      { kind: 'revive', amount: 5, unitId: 'blue_eyes' }), exhaust: true, tags: ['dragon'] },
    card('trade_in', 'Trade-In', 1, 'spell', 'common', 'Discard 1 card. Draw 2. If you discarded a Blue-Eyes, draw 3 instead.',
      { kind: 'discardForDraw', amount: 2, unitId: 'blue_eyes' }),
    card('dark_magical_circle', 'Dark Magical Circle', 0, 'spell', 'starter', 'Draw 1. If Dark Magician is out, draw 2 instead.',
      { kind: 'draw', amount: 1, unlessUnit: 'dark_magician' }, { kind: 'draw', amount: 2, ifUnit: 'dark_magician' }),
    { ...card('swords_of_revealing_light', 'Swords of Revealing Light', 1, 'spell', 'uncommon', 'Gain 5 Block at the start of each of your next 3 turns. Exhaust.',
      { kind: 'blockTurns', amount: 5, turns: 3, later: true }), exhaust: true },
    card('dark_burn', 'Dark Burning Magic', 1, 'spell', 'uncommon', 'At the start of each enemy turn, deal 5 damage to one enemy for 3 turns. If Dark Magician and Dark Magician Girl are out, deal 5 to ALL enemies for 4 turns instead.',
      { kind: 'damageTurns', amount: 5, target: 'single', turns: 3, later: true, unlessUnits: ['dark_magician', 'dark_magician_girl'] },
      { kind: 'damageTurns', amount: 5, target: 'all', turns: 4, later: true, ifUnits: ['dark_magician', 'dark_magician_girl'] }),
    { ...card('dark_magic_attack', 'Dark Magic Attack', 3, 'spell', 'uncommon', 'Deal 6 damage. 12 if Dark Magician is out. 24 if both magicians are out.',
      dmg(6),
      { kind: 'damage', amount: 6, target: 'single', ifUnit: 'dark_magician' },
      { kind: 'damage', amount: 12, target: 'single', ifUnits: ['dark_magician', 'dark_magician_girl'] }), tags: ['dark-magician'] },
    { ...card('sages_stone', "Sage's Stone", 1, 'spell', 'common', "If Dark Magician Girl is out and Dark Magician isn't, summon Dark Magician. Otherwise, draw 2.",
      { kind: 'summon', amount: 0, unitId: 'dark_magician', ifUnit: 'dark_magician_girl', unlessUnit: 'dark_magician' },
      { kind: 'draw', amount: 2, otherwise: true }), tags: ['dark-magician'] },
    { ...card('bond_teacher_student', 'Bond Between Teacher and Student', 2, 'spell', 'uncommon', 'If Dark Magician is out, summon Dark Magician Girl. Both gain 5 Block.',
      { kind: 'summon', amount: 0, unitId: 'dark_magician_girl', ifUnit: 'dark_magician', unlessUnit: 'dark_magician_girl' },
      { kind: 'blockUnits', amount: 5, unitId: 'dark_magician' },
      { kind: 'blockUnits', amount: 5, unitId: 'dark_magician_girl' }), tags: ['dark-magician'] },
    card('mirror_force', 'Mirror Force', 2, 'trap', 'uncommon', 'Gain 8 Block. Deal 8 damage to every enemy that intends to attack.',
      block(8), { kind: 'damage', amount: 8, target: 'attackers' }),
    { ...card('multiply', 'Multiply', 1, 'spell', 'uncommon', 'Requires Kuriboh. This turn he cancels every enemy attack, of any size. He is destroyed when the enemy turn ends. Exhaust.',
      { kind: 'multiply', amount: 1, unitId: 'kuriboh', requires: ['kuriboh'] }), exhaust: true },
    card('winged_kuriboh', 'Winged Kuriboh', 1, 'summon', 'uncommon', "Summon Winged Kuriboh (0/1). When he's destroyed, you and your summons take no damage for the rest of the turn.",
      summon('winged_kuriboh')),
    { ...card('twin_burst', 'Dark Magic Twin Burst', 3, 'spell', 'rare', 'Requires Dark Magician and Dark Magician Girl. Deal 22 damage to one enemy.',
      { kind: 'damage', amount: 22, target: 'single', requires: ['dark_magician', 'dark_magician_girl'] }), tags: ['dark-magician'] },
    { ...card('magicians_navigation', "Magician's Navigation", 2, 'spell', 'starter', "Summon Dark Magician. If he's out, summon Dark Magician Girl. If both are out, each gains 6 Block.",
      { kind: 'summon', amount: 6, unitId: 'dark_magician', altUnitId: 'dark_magician_girl' }), tags: ['dark-magician'] },
    card('eternal_soul', 'Eternal Soul', 1, 'spell', 'starter', 'Gain 5 Block. If Dark Magician is out, he gains 5 Block too.',
      block(5), { kind: 'blockUnits', amount: 5, unitId: 'dark_magician', ifUnit: 'dark_magician' }),
    card('magicians_rod', "Magician's Rod", 1, 'spell', 'common', 'Gain 4 Block. Look at the top 3 cards, add 1 Magician card to your hand.',
      block(4), { kind: 'dig', amount: 3, tag: 'dark-magician' }),
    { ...card('thousand_knives', 'Thousand Knives', 1, 'spell', 'starter', 'Deal 4 damage. If Dark Magician is out: deal 6, plus 3 to every other enemy.',
      { kind: 'damage', amount: 4, target: 'single', unlessUnit: 'dark_magician' },
      { kind: 'damage', amount: 6, target: 'single', ifUnit: 'dark_magician' },
      { kind: 'damage', amount: 3, target: 'other', ifUnit: 'dark_magician' }), tags: ['dark-magician'] },
    card('magic_cylinder', 'Magic Cylinder', 2, 'trap', 'starter', "Gain 6 Block. Deal damage equal to one enemy's intended attack this turn (max 10).",
      block(6), { kind: 'reflect', amount: 10, target: 'single' }),
    card('kuriboh', 'Kuriboh', 1, 'summon', 'starter', 'Summon Kuriboh (0/1). He never attacks. Enemies must target him first. He cancels the next enemy attack (a single-target attack up to 12 damage, or an entire AoE). Then he is destroyed.',
      summon('kuriboh')),
    { ...card('dark_hole', 'Dark Hole', 3, 'spell', 'rare', 'Remove all enemy buffs. Deal 8 damage to all enemies. This turn, enemies deal 5 less damage. Exhaust.',
      { kind: 'dispel', amount: 0, target: 'all' },
      dmg(8, 'all'),
      { kind: 'weaken', amount: 5, target: 'all' }), exhaust: true },
  ];
  const generics: CardDef[] = [
    // common
    card('pot_of_greed', 'Pot of Greed', 1, 'spell', 'common', 'Draw 2.', { kind: 'draw', amount: 2 }),
    card('upstart_goblin', 'Upstart Goblin', 0, 'spell', 'common', 'Draw 1. The enemy with the lowest HP heals 3.',
      { kind: 'draw', amount: 1 }, { kind: 'healEnemy', amount: 3, target: 'lowest' }),
    card('hinotama', 'Hinotama', 1, 'spell', 'common', 'Deal 7 damage.', dmg(7)),
    card('sakuretsu_armor', 'Sakuretsu Armor', 1, 'trap', 'common', 'Gain 5 Block. The next enemy that attacks this turn takes 6 damage.',
      block(5), { kind: 'counterNext', amount: 6 }),
    card('waboku', 'Waboku', 1, 'trap', 'common', 'Gain 4 Block. Your summons take half damage this turn.',
      block(4), { kind: 'halfUnitDamage', amount: 0 }),
    { ...card('mystical_space_typhoon', 'Mystical Space Typhoon', 0, 'spell', 'common', 'Remove 1 buff from an enemy. Draw 1. Exhaust.',
      { kind: 'dispelOne', amount: 0, target: 'single' }, { kind: 'draw', amount: 1 }), exhaust: true },
    // uncommon
    { ...card('monster_reborn', 'Monster Reborn', 2, 'spell', 'uncommon', 'Summon a monster from your Graveyard at half its max HP. Exhaust.',
      { kind: 'reborn', amount: 50 }), exhaust: true },
    card('graceful_charity', 'Graceful Charity', 1, 'spell', 'uncommon', 'Draw 3, then discard 2.',
      { kind: 'drawThenDiscard', amount: 3, discard: 2 }),
    card('axe_of_despair', 'Axe of Despair', 1, 'spell', 'uncommon', 'One summon gains +3 attack for the rest of the combat. If that summon is destroyed, return this card to your hand.',
      { kind: 'equip', amount: 3, target: 'ally' }),
    card('raigeki', 'Raigeki', 3, 'spell', 'uncommon', 'Deal 10 damage to all enemies.', dmg(10, 'all')),
    { ...card('dian_keto', 'Dian Keto the Cure Master', 1, 'spell', 'uncommon', 'Heal 4 HP. Exhaust.', { kind: 'healPlayer', amount: 4 }), exhaust: true },
    { ...card('shrink', 'Shrink', 1, 'spell', 'uncommon', "Halve one enemy's next attack. Exhaust.", { kind: 'halve', amount: 0, target: 'single' }), exhaust: true },
    card('negate_attack', 'Negate Attack', 1, 'trap', 'uncommon', 'Prevent up to 10 damage from the next enemy attack this turn.', { kind: 'negateNext', amount: 10 }),
    { ...card('change_of_heart', 'Change of Heart', 2, 'spell', 'uncommon', "One enemy's intended attack hits a random other enemy instead. If it's alone, it hits itself for half. Exhaust.",
      { kind: 'redirect', amount: 0, target: 'single' }), exhaust: true },
    card('scapegoat', 'Scapegoat', 1, 'spell', 'uncommon', "Fill your empty summon slots with Sheep tokens (0/4). They can't attack.",
      { kind: 'fillTokens', amount: 0, unitId: 'sheep' }),
    // rare
    { ...card('card_of_sanctity', 'Card of Sanctity', 1, 'spell', 'rare', 'Draw until you have 5 cards in hand. Exhaust.', { kind: 'drawTo', amount: 5 }), exhaust: true },
    card('limiter_removal', 'Limiter Removal', 2, 'spell', 'rare', 'Your summons gain +4 attack this turn. At the end of the turn, each loses 4 HP.',
      { kind: 'buffUnits', amount: 4, temporary: true }, { kind: 'limiterDrain', amount: 4 }),
    { ...card('double_spell', 'Double Spell', 1, 'spell', 'rare', 'Your next Spell this turn is played twice. Exhaust.', { kind: 'doubleSpell', amount: 1 }), exhaust: true },
    card('premature_burial', 'Premature Burial', 1, 'spell', 'rare', 'Lose 5 HP. Summon a monster from your Graveyard at full HP.',
      { kind: 'loseHp', amount: 5 }, { kind: 'reborn', amount: 100 }),
  ];
  for (const g of generics) cards.push({ ...g, generic: true });
  cards.forEach((x) => c.cards.set(x.id, x));

  const enemies: EnemyDef[] = [
    { id: 'hollow_imp', name: 'Hollow Imp', maxHealth: 20, tier: 'normal', keywords: 0, mode: 'cycle', art: 'imp', role: 'brute',
      intents: [{ kind: 'attack', amount: 6 }, { kind: 'block', amount: 5 }, { kind: 'attack', amount: 8 }] },
    { id: 'cinder_hound', name: 'Cinder Hound', maxHealth: 26, tier: 'normal', keywords: 0, mode: 'weighted', art: 'hound', role: 'sweeper',
      intents: [{ kind: 'sweep', amount: 8, weight: 3 }, { kind: 'buff', amount: 2, weight: 1 }] },
    { id: 'shade_archer', name: 'Shade Archer', maxHealth: 16, tier: 'normal', keywords: KW.Flying, mode: 'cycle', art: 'archer', role: 'hunter',
      intents: [{ kind: 'charge', amount: 0 }, { kind: 'hunt', amount: 0 }] },
    { id: 'grave_knight', name: 'Grave Knight', maxHealth: 62, tier: 'elite', keywords: 0, mode: 'cycle', art: 'knight', role: 'brute',
      intents: [{ kind: 'block', amount: 10 }, { kind: 'attack', amount: 12 }, { kind: 'attack', amount: 10 }, { kind: 'buff', amount: 3 }] },
    { id: 'storm_tyrant', name: 'Storm Tyrant', maxHealth: 150, tier: 'boss', keywords: KW.Flying, mode: 'cycle', art: 'tyrant', role: 'sweeper',
      intents: [{ kind: 'buff', amount: 3 }, { kind: 'hunt', amount: 0 }, { kind: 'sweep', amount: 14 },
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
  c.characters = [
    { id: 'yugi', name: 'Yugi', title: 'King of Games', art: 'yugi', maxHp: 60, energy: 4,
      starterDeck: ['magicians_navigation', 'magicians_navigation', 'thousand_knives', 'thousand_knives', 'dark_magical_circle', 'dark_magical_circle', 'magic_cylinder', 'magic_cylinder', 'eternal_soul', 'kuriboh'],
      rewardCards: ['magicians_rod', 'sages_stone', 'swords_of_revealing_light', 'bond_teacher_student', 'dark_burn', 'dark_magic_attack', 'mirror_force', 'multiply', 'winged_kuriboh', 'dark_hole', 'twin_burst'],
      blurb: 'A Dark Magician deck with 4 energy. Summon Dark Magician, then Dark Magician Girl. Your spells hit harder once both magicians are in play.',
      description: [
        ['A ', { text: 'Dark Magician', bold: true }, ' deck with ', { text: '4 energy', bold: true }, '.'],
        ['Summon ', { text: 'Dark Magician', bold: true }, ', then ', { text: 'Dark Magician Girl', bold: true }, '. Your spells hit harder once both magicians are in play.'],
      ] },
    { id: 'kiba', name: 'Kaiba', title: 'Blue-Eyes Duelist', art: 'kiba', maxHp: 75,
      starterDeck: ['maiden', 'maiden', 'blue_eyes', 'blue_eyes', 'dragon_shrine', 'dragon_shrine', 'white_stone', 'white_stone', 'scale_guard', 'scale_guard'],
      rewardCards: ['maiden', 'blue_eyes', 'dragon_shrine', 'white_stone', 'scale_guard', 'burst_stream', 'frost_breath', 'roar', 'azure_eyes', 'ultimate_fusion', 'trade_in', 'silvers_cry', 'melody_dragon', 'roar_blue_eyed'],
      blurb: 'A Blue-Eyes deck with 75 HP. Summon Blue-Eyes White Dragon. Up to 3 can be on the field.',
      description: [
        ['A ', { text: 'Blue-Eyes', bold: true }, ' deck with ', { text: '75 HP', bold: true }, '.'],
        ['Summon ', { text: 'Blue-Eyes White Dragon', bold: true }, '. Up to 3 can be on the field.'],
      ] },
  ];
  return c;
}
