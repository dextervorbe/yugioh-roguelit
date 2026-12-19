import { CardDef, KW, UnitDef } from '../src/core/defs';
import { Content } from '../src/core/content';

/** Plain cards and summons that exist only in tests, so rules can be checked without class card text getting in the way. */
export function addTestFixtures(c: Content): Content {
  const units: UnitDef[] = [
    { id: 'sigil_wisp', name: 'Sigil Wisp', attack: 2, health: 10, keywords: KW.Ranged, art: 'wisp' },
    { id: 'rune_sentinel', name: 'Rune Sentinel', attack: 2, health: 10, keywords: KW.Guard, art: 'sentinel' },
    { id: 'ember_drake', name: 'Ember Drake', attack: 2, health: 10, keywords: KW.Flying, art: 'drake' },
    { id: 'pale_wyrm', name: 'Pale Wyrm', attack: 2, health: 10, keywords: KW.Flying | KW.Pierce, art: 'white_dragon' },
    { id: 'fuzzling', name: 'Fuzzling', attack: 2, health: 10, keywords: KW.Guard, art: 'fuzzling' },
    { id: 'twin_familiar', name: 'Twin Familiar', attack: 2, health: 10, keywords: KW.Echo, art: 'familiar' },
  ];
  const card = (id: string, cost: number, ...effects: CardDef['effects']): CardDef =>
    ({ id, name: id, cost, type: effects[0].kind === 'summon' ? 'summon' : 'spell', rarity: 'common', text: id, effects });
  const cards: CardDef[] = [
    card('strike', 1, { kind: 'damage', amount: 6, target: 'single' }),
    card('claw', 1, { kind: 'damage', amount: 7, target: 'single' }),
    card('dark_bolt', 2, { kind: 'damage', amount: 11, target: 'single' }),
    card('ward', 1, { kind: 'block', amount: 5 }),
    card('summon_wisp', 1, { kind: 'summon', amount: 0, unitId: 'sigil_wisp' }),
    card('summon_fuzzling', 1, { kind: 'summon', amount: 0, unitId: 'fuzzling' }),
    card('summon_sentinel', 2, { kind: 'summon', amount: 0, unitId: 'rune_sentinel' }),
    card('summon_drake', 2, { kind: 'summon', amount: 0, unitId: 'ember_drake' }),
    card('summon_familiar', 2, { kind: 'summon', amount: 0, unitId: 'twin_familiar' }),
    card('summon_wyrm', 3, { kind: 'summon', amount: 0, unitId: 'pale_wyrm' }),
  ];
  units.forEach((u) => c.units.set(u.id, u));
  cards.forEach((x) => c.cards.set(x.id, x));
  return c;
}
