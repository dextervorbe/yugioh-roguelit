import { Combat } from '../src/core/combat';
import { KW, kwList } from '../src/core/defs';
import { defaultContent, Content } from '../src/core/content';
import { generateMap, startNodes } from '../src/core/map';
import { Rng } from '../src/core/rng';
import { Run, characterArt } from '../src/core/run';
import { addTestFixtures } from './fixtures';

let pass = 0, fail = 0;
const check = (ok: boolean, name: string) => { if (ok) pass++; else { fail++; console.log('FAIL: ' + name); } };
const lib = addTestFixtures(defaultContent());
check(lib.validate().length === 0, 'content validates ' + lib.validate().join(';'));

// RNG
{
  const a = new Rng(42), b = new Rng(42);
  let same = true; for (let i = 0; i < 1000; i++) same &&= a.nextU32() === b.nextU32();
  check(same, 'rng deterministic');
  const r = new Rng(7); const counts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 60000; i++) counts[r.range(0, 6)]++;
  check(counts.every((c) => c > 9400 && c < 10600), 'rng uniform ' + counts);
  const c = new Rng(new Rng(99).s); check(c.nextU32() === new Rng(99).nextU32(), 'rng state round-trip');
}

// Map
const mapStats = { forks: 0, sameForks: 0, types: {} as Record<string, number>, why: {} as Record<string, number> };
for (let seed = 1; seed <= 300; seed++) {
  const m = generateMap(new Rng(seed));
  const seen = new Set(startNodes(m)); const stack = [...seen];
  while (stack.length) for (const n of m.nodes[stack.pop()!].next) if (!seen.has(n)) { seen.add(n); stack.push(n); }
  check(seen.size === m.nodes.length, `map ${seed} reachable`);
  check(m.nodes.filter((n) => n.type !== 'boss').every((n) => n.next.length > 0), `map ${seed} no dead ends`);
  check(m.nodes.every((n) => n.next.every((x) => m.nodes[x].row === n.row + 1)), `map ${seed} rows`);
  check(startNodes(m).length >= 2, `map ${seed} starts`);
  check(m.nodes.filter((n) => n.row < 4).every((n) => n.type !== 'elite' && n.type !== 'rest'), `map ${seed} early`);
  check(m.nodes.filter((n) => n.row === 0).every((n) => n.type === 'duel'), `map ${seed} first floor is a duel`);
  const treasureRow = Math.floor(m.rows / 2) + 1;
  check(m.nodes.every((n) => n.type !== 'shop' || Math.abs(n.row - treasureRow) > 1), `map ${seed} no shop beside treasure`);
  check(m.nodes.every((n) => !['elite', 'rest', 'shop'].includes(n.type) || n.next.every((x) => m.nodes[x].type !== n.type)), `map ${seed} no special twice in a row`);
  for (const n of m.nodes) {
    mapStats.forks += n.next.length > 1 ? 1 : 0;
    const kids = n.next.map((x) => m.nodes[x].type);
    mapStats.sameForks += n.next.length > 1 && new Set(kids).size < kids.length && n.row + 1 !== treasureRow && n.row + 1 < m.rows - 1 ? 1 : 0;
    if (n.type !== 'boss') mapStats.types[n.type] = (mapStats.types[n.type] ?? 0) + 1;
  }
  // Walk every route: it must pass a rest and a shop before the pre-boss rest row, and never 5 fights in a row.
  let routesOk = true;
  const walk = (i: number, rest: boolean, shop: boolean, fights: number) => {
    const n = m.nodes[i];
    if (i === m.bossIndex) { if (!rest || !shop) { routesOk = false; mapStats.why[!rest ? 'rest' : 'shop'] = (mapStats.why[!rest ? 'rest' : 'shop'] ?? 0) + 1; } return; }
    const f = n.type === 'duel' || n.type === 'elite' ? fights + 1 : 0;
    if (f > 4) { routesOk = false; mapStats.why.fights = (mapStats.why.fights ?? 0) + 1; }
    const mid = n.row < m.rows - 1;
    for (const x of n.next) if (routesOk) walk(x, rest || (mid && n.type === 'rest'), shop || (mid && n.type === 'shop'), f);
  };
  for (const s of startNodes(m)) walk(s, false, false, 0);
  check(routesOk, `map ${seed} every route has a rest and a shop and at most 4 fights in a row`);
  const edges = m.nodes.flatMap((n) => n.next.filter((x) => x !== m.bossIndex).map((x) => [n.row, n.col, m.nodes[x].col]));
  check(!edges.some((e1) => edges.some((e2) => e1[0] === e2[0] && (e1[1] - e2[1]) * (e1[2] - e2[2]) < 0)), `map ${seed} no crossings`);
}
{
  const total = Object.values(mapStats.types).reduce((a, b) => a + b, 0);
  console.log('map mix: ' + Object.entries(mapStats.types).map(([t, n]) => `${t} ${(100 * n / total).toFixed(1)}%`).join(', ')
    + ` | forks with a repeated type: ${mapStats.sameForks}/${mapStats.forks} | route misses: ${JSON.stringify(mapStats.why)}`);
}
{
  const normal = lib.encounters.filter((e) => e.tier === 'normal');
  check(normal.filter((e) => e.minFloor <= 0).every((e) => e.enemies.length === 1), 'opening duels are one enemy');
  check(normal.some((e) => e.minFloor <= 1 && e.enemies.length === 2) && normal.some((e) => e.minFloor <= 1 && e.enemies.length === 3), 'later duels can be two or three enemies');
  check(normal.every((e) => e.enemies.length <= 3) && lib.encounters.filter((e) => e.tier !== 'normal').every((e) => e.enemies.length === 1), 'this map caps minions at 3 and bosses stay alone');
  let opening = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const run = Run.create(lib, seed);
    run.enter(run.reachable()[0]);
    opening += run.combat!.s.enemies.length === 1 ? 1 : 0;
  }
  check(opening === 30, 'the first fight is always one enemy');
}

const fight = (deck: string[], ...enemies: string[]) => Combat.start(lib, deck, enemies, 50, 50, new Rng(1));
const rep = (id: string, n = 10) => Array(n).fill(id);
{
  let c = fight(rep('strike'), 'hollow_imp');
  check(c.s.hand.length === 5 && c.s.energy === 3 && c.s.draw.length === 5, 'start hand');
  check(c.play(0) === 'needsTarget', 'needs target');
  check(c.play(0, 0) === 'ok' && c.s.enemies[0].health === 14, 'strike 6');
  c.play(0, 0); c.play(0, 0);
  check(c.play(0, 0) === 'noEnergy', 'energy');
  c.endTurn(); check(c.s.hp === 44 && c.s.turn === 2 && c.s.hand.length === 3, 'imp hits 6 and the unplayed cards stay');

  c = fight(rep('ward'), 'hollow_imp'); c.play(0); c.endTurn();
  check(c.s.hp === 49 && c.s.block === 0, 'block absorbs and resets');
  c = fight(rep('ward', 5), 'hollow_imp'); c.play(0); c.endTurn();
  check(c.s.hand.length === 5 && c.events.some((e) => e.t === 'shuffled'), 'reshuffle');
  const kept = fight(rep('strike'), 'hollow_imp');
  kept.play(0, 0); kept.play(0, 0);
  const left = kept.s.hand.map((ci) => ci.uid);
  check(left.length === 3, 'playing 2 from 5 leaves 3');
  kept.endTurn();
  check(kept.s.hand.length === 4 && left.every((uid) => kept.s.hand.some((ci) => ci.uid === uid)), 'the next turn keeps those 3 and draws 1');
  c = fight(rep('summon_sentinel'), 'shade_archer'); c.play(0); c.endTurn();
  check(c.s.enemies[0].health === 16, 'ground cannot hit flying');
  c = fight(rep('summon_wisp'), 'shade_archer'); c.play(0); c.endTurn();
  check(c.s.enemies[0].health === 14, 'ranged hits flying');
  c = fight(['magicians_navigation'], 'shade_archer'); c.s.energy = 4; c.play(0); c.endTurn();
  check(c.s.enemies[0].health === 14, 'a Mage summon still reaches flying enemies');
  c = fight(rep('summon_sentinel'), 'hollow_imp'); c.play(0); c.endTurn();
  check(c.s.hp === 50 && c.s.units[0]!.health === 4, 'guard intercepts');
  c = fight(['summon_sentinel', 'summon_wisp', 'summon_fuzzling', 'summon_drake', 'summon_familiar'], 'grave_knight');
  c.s.energy = 10;
  c.s.units[0] = { uid: 80, unitId: 'rune_sentinel', attack: 2, health: 10, maxHealth: 10, keywords: 0, block: 0 };
  c.s.units[1] = { uid: 81, unitId: 'sigil_wisp', attack: 2, health: 10, maxHealth: 10, keywords: 0, block: 0 };
  c.s.units[2] = { uid: 82, unitId: 'fuzzling', attack: 2, health: 10, maxHealth: 10, keywords: 0, block: 0 };
  c.s.hand = [{ uid: 83, cardId: 'summon_drake' }, { uid: 84, cardId: 'summon_wisp' }];
  const keptUids = c.s.units.map((u) => u?.uid);
  check(c.canPlay(1) === 'duplicate' && c.play(1) === 'duplicate' && c.s.units[1]?.uid === 81, 'a second copy of the same summon cannot join the field');
  check(c.s.units.every((u) => u) && c.canPlay(0) === 'needsReplace' && c.play(0) === 'needsReplace' && c.s.energy === 10 && c.s.units.every((u, i) => u?.uid === keptUids[i]), 'a full field waits for you to choose who leaves');
  check(c.play(0, -1, 1) === 'ok' && c.s.units[1]?.unitId === 'ember_drake' && c.s.units[1]?.uid !== keptUids[1] && c.s.units[0]?.uid === keptUids[0] && c.s.units[2]?.uid === keptUids[2], 'the chosen summon is replaced and the other two stay');
  c = fight(rep('summon_wyrm'), 'hollow_imp', 'hollow_imp'); c.s.enemies[0].health = 1; c.play(0); c.endTurn();
  check(c.s.enemies[0].health === 0 && c.s.enemies[1].health === 19, 'pierce overflow');
  c = fight(rep('summon_familiar'), 'grave_knight'); c.play(0); c.endTurn();
  check(c.s.enemies[0].health === 58, 'echo twice');
  c = fight(rep('ward'), 'shade_archer'); c.endTurn();
  const charged = c.intentDamage(c.s.enemies[0]);
  check(c.s.enemies[0].charged && charged >= 16 && charged <= 24, 'charge preview');
  c.endTurn(); check(c.s.hp === 50 - charged, 'a charged hunter hits for the shown damage');
  const hunt = fight(['strike'], 'shade_archer');
  hunt.s.units[0] = { uid: 70, unitId: 'sigil_wisp', attack: 5, health: 10, maxHealth: 10, keywords: 0, block: 0 };
  hunt.s.units[1] = { uid: 71, unitId: 'maiden', attack: 2, health: 8, maxHealth: 8, keywords: 0, block: 0 };
  hunt.s.enemies[0].charged = false;
  hunt.s.enemies[0].intent = { kind: 'hunt', amount: 9 };
  hunt.endTurn();
  check(hunt.s.units[0]!.health === 1 && hunt.s.units[1]!.health === 8 && hunt.s.hp === 50, 'a hunter hits the highest-attack summon');
  const focus = fight(['strike'], 'grave_knight');
  focus.s.units[0] = { uid: 73, unitId: 'rune_sentinel', attack: 2, health: 10, maxHealth: 10, keywords: KW.Guard, block: 0 };
  focus.s.units[1] = { uid: 74, unitId: 'kuriboh', attack: 0, health: 1, maxHealth: 1, keywords: 0, block: 0 };
  focus.s.enemies[0].charged = false;
  focus.s.enemies[0].intent = { kind: 'attack', amount: 20 };
  focus.endTurn();
  check(!focus.s.units[1] && focus.s.units[0]!.health === 10 && focus.s.hp === 50, 'a big single-target attack must hit Kuriboh before a guard or you');
  const focusHunt = fight(['strike'], 'shade_archer');
  focusHunt.s.units[0] = { uid: 75, unitId: 'sigil_wisp', attack: 5, health: 10, maxHealth: 10, keywords: 0, block: 0 };
  focusHunt.s.units[1] = { uid: 76, unitId: 'kuriboh', attack: 0, health: 1, maxHealth: 1, keywords: 0, block: 0 };
  focusHunt.s.enemies[0].charged = false;
  focusHunt.s.enemies[0].intent = { kind: 'hunt', amount: 20 };
  focusHunt.endTurn();
  check(!focusHunt.s.units[1] && focusHunt.s.units[0]!.health === 10 && focusHunt.s.hp === 50, 'a hunter must hit Kuriboh before the highest-attack summon');
  const sweep = fight(['strike'], 'cinder_hound');
  sweep.s.units[0] = { uid: 72, unitId: 'rune_sentinel', attack: 2, health: 10, maxHealth: 10, keywords: 8, block: 0 };
  sweep.s.enemies[0].intent = { kind: 'sweep', amount: 5 };
  sweep.endTurn();
  check(sweep.s.hp === 45 && sweep.s.units[0]!.health === 5, 'a sweeper hits you and every summon, and a guard does not take your hit');
  c = fight(rep('dark_bolt'), 'shade_archer'); c.s.enemies[0].health = 5; c.play(0, 0);
  check(c.s.phase === 'won' && c.play(0, 0) === 'notPlayerTurn', 'win');
}

function settleChoice(c: Combat) {
  while (c.choice) {
    const offer = c.choice;
    if (offer.mode === 'replace') { c.passChoice(); break; }
    const hit = offer.cards.find((ci) => c.canChoose(ci.uid));
    if (hit) c.choose(hit.uid);
    else { c.passChoice(); break; }
  }
}

function autoplay(run: Run, policySeed: number): string {
  const p = new Rng(policySeed); const log: string[] = [];
  let botTurn = -1, botPlays = 0;
  for (let step = 0; step < 6000; step++) {
    const s = run.s;
    switch (s.phase) {
      case 'victory': case 'defeat': return log.join('|') + '|' + s.phase;
      case 'map': { const o = run.reachable(); if (!o.length) throw new Error('stuck'); run.enter(p.pick(o)); log.push('N' + s.current); break; }
      case 'combat': {
        const c = run.combat!; let played = false;
        // A 0-cost draw card can redraw itself forever once the whole deck is in hand, so the bot gives up on the turn.
        if (c.s.turn !== botTurn) { botTurn = c.s.turn; botPlays = 0; }
        if (++botPlays <= 40) for (let i = 0; i < c.s.hand.length; i++) {
          if (c.canPlay(i) !== 'ok') continue;
          if (c.play(i, c.s.enemies.findIndex((e) => e.health > 0)) === 'ok') {
            settleChoice(c);
            played = true;
            break;
          }
        }
        if (!played) { c.endTurn(); settleChoice(c); }
        c.events.length = 0;
        run.afterCombat();
        break;
      }
      case 'reward': run.chooseReward(p.range(-1, 3)); log.push('R' + s.deck.length); break;
      case 'rest': run.rest(); break;
      case 'shop': if (p.chance(0.5)) run.buy(p.range(0, 5)); run.leaveShop(); break;
      case 'event': run.leaveEvent(); break;
    }
  }
  throw new Error('no finish');
}

{
  const w = Run.create(lib, 5, 'kiba');
  const kibaStart = ['maiden', 'blue_eyes', 'dragon_shrine', 'white_stone', 'scale_guard'];
  check(w.s.maxHp === 75 && w.s.deck.length === 10 && kibaStart.every((id) => w.s.deck.filter((c) => c === id).length === 2) && !w.s.deck.includes('frost_breath') && !w.s.deck.includes('burst_stream') && !w.s.deck.includes('azure_eyes') && !w.s.deck.includes('claw'), 'kiba starts with two copies of five cards and 75 HP');
  const y = Run.create(lib, 5, 'yugi');
  const yugiStart = ['magic_cylinder', 'magicians_navigation', 'dark_magical_circle', 'thousand_knives'];
  check(y.s.maxHp === 60 && y.s.deck.length === 10 && yugiStart.every((id) => y.s.deck.filter((c) => c === id).length === 2) && y.s.deck.includes('eternal_soul') && y.s.deck.includes('kuriboh') && !y.s.deck.includes('dark_burn') && !y.s.deck.includes('dark_hole') && characterArt(lib, y.s) === 'yugi', 'yugi starts with his ten-card magician deck');
  const yugiRewards = lib.classPool('yugi').map((c) => c.id);
  check(yugiRewards.includes('dark_hole') && yugiRewards.includes('multiply') && yugiRewards.includes('dark_magic_attack'), 'yugi can be offered the other cards');
  const kibaRewards = lib.classPool('kiba').map((c) => c.id);
  check(!kibaRewards.includes('dark_hole') && !kibaRewards.includes('multiply') && kibaRewards.includes('burst_stream') && kibaRewards.includes('azure_eyes') && kibaRewards.includes('frost_breath') && kibaRewards.includes('maiden'), 'kaiba can be offered the other Blue-Eyes cards and extra copies');
  check(!yugiRewards.includes('burst_stream') && !yugiRewards.includes('azure_eyes'), 'yugi is not offered Kaiba cards');
  const old = JSON.parse(Run.create(lib, 6).serialize()); delete old.characterId;
  check(Run.load(lib, JSON.stringify(old)).s.characterId === 'yugi', 'old saves default to yugi');
  const legacy = Run.create(lib, 6, 'yugi').serialize();
  const magusSave = legacy.replace('"characterId":"yugi"', '"characterId":"magus"');
  check(Run.load(lib, magusSave).s.characterId === 'yugi', 'magus saves become yugi');
  let crashes = 0; for (let i = 0; i < 500; i++) for (const ch of ['kiba']) { try { autoplay(Run.create(lib, i + 99, ch), i); } catch { crashes++; } }
  check(crashes === 0, 'kiba fuzz no crashes');
}
{
  const add = (c: Combat, id: string) => { c.s.hand.push({ uid: c.s.nextUid++, cardId: id }); return c.s.hand.length - 1; };
  let c = fight(['strike'], 'grave_knight');
  c.s.energy = 30;
  check(kwList(lib.unit('blue_eyes').keywords).join(',') === 'Dragon' && kwList(lib.unit('azure_eyes').keywords).join(',') === 'Dragon', 'blue-eyes and azure-eyes are typed Dragon');
  check(kwList(lib.unit('dark_magician').keywords).join(',') === 'Mage' && kwList(lib.unit('dark_magician_girl').keywords).join(',') === 'Mage' && kwList(lib.unit('maiden').keywords).join(',') === 'Mage', 'both magicians and Maiden are typed Mage');
  check(lib.card('maiden').type === 'mage', 'Maiden is a mage card');
  check(c.play(add(c, 'blue_eyes'), 0) === 'ok' && c.s.units.some((u) => u?.unitId === 'blue_eyes' && u.attack === 5) && c.s.enemies[0].health === 62 && c.s.exhausted.some((card) => card.cardId === 'blue_eyes') && !c.s.discard.some((card) => card.cardId === 'blue_eyes'), 'playing Blue-Eyes summons at 5 attack and exhausts the card');
  const reach = fight(['strike'], 'shade_archer');
  reach.s.energy = 5;
  reach.play(add(reach, 'blue_eyes'));
  reach.endTurn();
  check(reach.s.enemies[0].health === 11, 'a Dragon summon still reaches flying enemies');
  check(c.play(add(c, 'burst_stream'), 0) === 'ok' && c.s.enemies[0].health === 58, 'burst stream deals 4 to all with one Blue-Eyes out');
  check(lib.card('burst_stream').cost === 2 && lib.card('burst_stream').rarity === 'uncommon', 'burst stream is a 2-cost uncommon');
  const bare = fight(['strike'], 'grave_knight');
  bare.s.energy = 10;
  const bareEnergy = bare.s.energy;
  const bareHand = bare.s.hand.length;
  check(bare.play(add(bare, 'burst_stream'), 0) === 'unmet' && bare.s.enemies[0].health === 62 && bare.s.energy === bareEnergy && bare.s.hand.length === bareHand + 1, 'burst stream cannot be played without Blue-Eyes');
  check(bare.play(add(bare, 'ultimate_fusion'), 0) === 'unmet' && bare.s.enemies[0].health === 62 && bare.s.energy === bareEnergy && bare.s.hand.length === bareHand + 2, 'ultimate fusion cannot be played without 3 Blue-Eyes');
  c.s.energy = 10;
  const oneEnergy = c.s.energy;
  check(c.play(add(c, 'ultimate_fusion'), 0) === 'unmet' && c.s.enemies[0].health === 58 && c.s.energy === oneEnergy, 'ultimate fusion cannot be played with only one Blue-Eyes');
  const eyes = c.s.units.find((u) => u?.unitId === 'blue_eyes')!;
  check(c.play(add(c, 'scale_guard')) === 'ok' && c.s.block === 5 && eyes.block === 4, 'scale guard gives 5 block to you and 4 block to each Blue-Eyes');
  check(c.play(add(c, 'summon_wisp')) === 'ok', 'a non-dragon summon joins the field');
  const atk = eyes.attack;
  const wisp = c.s.units.find((u) => u?.unitId === 'sigil_wisp')!;
  check(c.play(add(c, 'roar')) === 'ok' && eyes.attack === atk + 3 && wisp.attack === 2, 'rallying roar adds 3 to Blue-Eyes only');
  c.endTurn();
  check(eyes.attack === atk, 'rallying roar wears off next turn');

  const frost = fight(['strike'], 'hollow_imp', 'cinder_hound');
  frost.s.energy = 10;
  frost.play(add(frost, 'frost_breath'), 0);
  check(frost.s.enemies[0].health === 15 && frost.s.enemies[1].health === 21 && frost.intentDamage(frost.s.enemies[0]) === 3, 'frost breath hits all and weakens');
  frost.play(add(frost, 'blue_eyes'), 0);
  check(frost.s.enemies[0].weak === 3, 'a Blue-Eyes on the field does not add to frost breath');
  frost.s.discardedThisTurn = true;
  const hp1 = frost.s.enemies[1].health;
  frost.s.energy = 10;
  frost.play(add(frost, 'frost_breath'), 0);
  check(frost.s.enemies[1].health === hp1 - 5, 'frost breath stays at 5 after a discard');
  check(frost.s.enemies[0].weak === 9 && frost.intentDamage(frost.s.enemies[0]) === 0, 'frost breath reduces the next attack by 6 after a discard this turn');
  check(lib.card('frost_breath').rarity === 'uncommon' && lib.card('frost_breath').cost === 2, 'frost breath is a 2-cost uncommon');

  const maid = fight(['strike'], 'grave_knight');
  maid.s.energy = 30;
  maid.play(add(maid, 'maiden'));
  const maidenUnit = maid.s.units.find((u) => u?.unitId === 'maiden');
  check(maid.s.block === 0 && !maid.choice && maidenUnit?.health === 8, 'maiden summons at 8 health and grants no block');
  maid.play(add(maid, 'blue_eyes'), 0);
  check(maid.s.block === 4, 'a Blue-Eyes summon grants 4 block while Maiden is out');
  maid.play(add(maid, 'blue_eyes'), 0);
  check(maid.s.block === 8, 'each Blue-Eyes summon grants 4 block while Maiden stays out');
  const maidenSlot = maid.s.units.findIndex((u) => u?.unitId === 'maiden');
  maid.s.units[maidenSlot] = null;
  const blockAfter = maid.s.block;
  maid.play(add(maid, 'blue_eyes'), 0);
  check(maid.s.block === blockAfter && maid.s.units.filter((u) => u?.unitId === 'blue_eyes').length === 3, 'a Blue-Eyes summon grants no extra block once Maiden is gone');
  const dragons = maid.s.units.filter((u) => u?.unitId === 'blue_eyes');
  dragons[0]!.health = 2;
  dragons[1]!.health = 7;
  const knightHp = maid.s.enemies[0].health;
  check(maid.play(add(maid, 'blue_eyes'), 0) === 'ok' && dragons[0]!.health === 7 && dragons[1]!.health === 10 && dragons[2]!.health === 10 && maid.s.block === blockAfter && maid.s.enemies[0].health === knightHp && maid.s.units.filter((u) => u?.unitId === 'blue_eyes').length === 3, 'a fourth Blue-Eyes heals every Blue-Eyes by 5 and does not summon');

  const crowded = fight(['strike'], 'hollow_imp');
  crowded.s.energy = 10;
  crowded.s.nextUid = 80;
  const makeWisp = (uid: number) => ({ uid, unitId: 'sigil_wisp', attack: 2, health: 10, maxHealth: 10, keywords: 0, block: 0 });
  crowded.s.units[0] = makeWisp(80);
  crowded.s.units[1] = makeWisp(81);
  crowded.s.units[2] = makeWisp(82);
  crowded.s.hand = [{ uid: 1, cardId: 'maiden' }];
  check(crowded.play(0) === 'needsReplace' && crowded.s.hand.some((card) => card.cardId === 'maiden'), 'Maiden on a full field asks which summon to replace');
  check(crowded.play(0, -1, 0) === 'ok' && crowded.s.units[0]?.unitId === 'maiden' && crowded.s.units[1]?.unitId === 'sigil_wisp' && crowded.s.block === 0, 'Maiden replaces the summon you chose and grants no block');

  const ward = fight(['strike'], 'grave_knight');
  ward.s.energy = 10;
  const wardEnergy = ward.s.energy;
  check(ward.play(add(ward, 'azure_eyes')) === 'unmet' && ward.s.energy === wardEnergy && !ward.s.units.some((u) => u), 'azure-eyes cannot be played without a Blue-Eyes or Maiden to sacrifice');
  ward.play(add(ward, 'summon_wisp'));
  check(ward.play(add(ward, 'azure_eyes')) === 'unmet', 'another summon cannot be sacrificed for azure-eyes');
  ward.s.hand = [];
  ward.play(add(ward, 'blue_eyes'), 0);
  check(ward.play(add(ward, 'azure_eyes')) === 'ok' && !ward.s.units.some((u) => u?.unitId === 'blue_eyes') && ward.s.units.some((u) => u?.unitId === 'azure_eyes' && u.attack === 3 && u.health === 12), 'azure-eyes sacrifices a Blue-Eyes and summons at 3/12');
  const wispWard = ward.s.units.find((u) => u?.unitId === 'sigil_wisp')!;
  check(ward.s.block === 0 && wispWard.block === 0, 'azure-eyes gives no block the turn it is summoned');
  ward.s.enemies[0].intent = { kind: 'block', amount: 1 };
  ward.endTurn();
  const azure = ward.s.units.find((u) => u?.unitId === 'azure_eyes')!;
  check(azure.block === 4 && wispWard.block === 4, 'at the start of your turn every summon gains 4 block while azure-eyes is out');
  const maidAzure = fight(['strike'], 'hollow_imp');
  maidAzure.s.energy = 10;
  maidAzure.play(add(maidAzure, 'maiden'));
  maidAzure.play(add(maidAzure, 'blue_eyes'), 0);
  check(maidAzure.play(add(maidAzure, 'azure_eyes')) === 'ok' && !maidAzure.s.units.some((u) => u?.unitId === 'maiden') && maidAzure.s.units.some((u) => u?.unitId === 'blue_eyes'), 'azure-eyes takes Maiden before a Blue-Eyes');

  const stonePlay = fight(['strike'], 'hollow_imp');
  stonePlay.s.energy = 5;
  check(stonePlay.play(add(stonePlay, 'white_stone')) === 'ok' && stonePlay.s.block === 4 && !stonePlay.choice && stonePlay.s.freeBlueEyes === 0, 'white stone gains 4 block and does not search');

  const dig = fight(['strike'], 'hollow_imp');
  dig.s.energy = 5;
  dig.s.hand = [
    { uid: dig.s.nextUid++, cardId: 'dragon_shrine' },
    { uid: 9, cardId: 'strike' },
  ];
  dig.s.draw = [
    { uid: 10, cardId: 'dark_bolt' },
    { uid: 1, cardId: 'strike' },
    { uid: 2, cardId: 'ward' },
    { uid: 3, cardId: 'blue_eyes' },
  ];
  dig.s.discard = [];
  check(dig.play(0) === 'ok' && dig.choice?.mode === 'discard' && dig.choice.cards.map((c) => c.cardId).join(',') === 'strike', 'dragon shrine asks for a card to discard');
  check(dig.choose(9) === true && dig.s.discard.some((c) => c.cardId === 'strike') && dig.choice?.mode === 'dig' && dig.choice.cards.map((c) => c.cardId).join(',') === 'blue_eyes,ward,strike', 'discarding opens the top 3');
  check(dig.choose(2) === false && dig.s.hand.length === 0 && dig.s.draw.length === 4, 'a card that is not a dragon cannot be taken');
  check(dig.choose(3) === true && dig.s.hand.some((ci) => ci.cardId === 'blue_eyes') && dig.s.draw.map((c) => c.cardId).join(',') === 'strike,ward,dark_bolt', 'dragon shrine adds the chosen dragon and puts the rest on the bottom');
  check(dig.choose(3) === false, 'the same searched card cannot be taken twice');

  const miss = fight(['strike'], 'hollow_imp');
  miss.s.energy = 5;
  miss.s.hand = [
    { uid: miss.s.nextUid++, cardId: 'dragon_shrine' },
    { uid: 9, cardId: 'strike' },
  ];
  miss.s.draw = [
    { uid: 10, cardId: 'dark_bolt' },
    { uid: 1, cardId: 'strike' },
    { uid: 2, cardId: 'ward' },
    { uid: 3, cardId: 'claw' },
  ];
  miss.s.discard = [];
  check(miss.play(0) === 'ok' && miss.choose(9) === true && miss.choice?.mode === 'dig', 'discarding opens the top 3 when none are dragons');
  miss.passChoice();
  check(!miss.choice && miss.s.hand.length === 0 && miss.s.draw.map((c) => c.cardId).join(',') === 'strike,ward,claw,dark_bolt', 'dragon shrine puts the looked-at cards on the bottom');

  const empty = fight(['strike'], 'hollow_imp');
  empty.s.energy = 5;
  empty.s.hand = [{ uid: empty.s.nextUid++, cardId: 'dragon_shrine' }];
  empty.s.draw = [{ uid: 1, cardId: 'strike' }];
  empty.s.discard = [];
  check(empty.play(0) === 'ok' && !empty.choice, 'dragon shrine does nothing when the hand has no card to discard');

  const cheap = fight(['strike'], 'hollow_imp');
  cheap.s.energy = 5;
  const cheapEyes = { uid: cheap.s.nextUid++, cardId: 'blue_eyes' };
  cheap.s.hand = [
    { uid: cheap.s.nextUid++, cardId: 'dragon_shrine' },
    { uid: 9, cardId: 'strike' },
    cheapEyes,
  ];
  cheap.s.draw = [
    { uid: 1, cardId: 'strike' },
    { uid: 2, cardId: 'ward' },
    { uid: 3, cardId: 'claw' },
  ];
  cheap.s.discard = [];
  check(cheap.costOf(lib.card('blue_eyes')) === 3, 'Blue-Eyes costs 3 before a discard');
  check(cheap.play(0) === 'ok' && cheap.choose(9) === true, 'discarding for Dragon Shrine marks the turn');
  cheap.passChoice();
  check(cheap.costOf(lib.card('blue_eyes')) === 2 && cheap.s.discardedThisTurn, 'Blue-Eyes costs 1 less after a discard this turn');
  cheap.s.energy = 2;
  check(cheap.play(cheap.s.hand.findIndex((c) => c.cardId === 'blue_eyes'), 0) === 'ok' && cheap.s.energy === 0 && cheap.s.units.some((u) => u?.unitId === 'blue_eyes'), 'the discounted Blue-Eyes can be played for 2');
  cheap.s.energy = 5;
  cheap.endTurn();
  cheap.s.hand.push({ uid: cheap.s.nextUid++, cardId: 'blue_eyes' });
  check(cheap.costOf(lib.card('blue_eyes')) === 3 && !cheap.s.discardedThisTurn, 'the discard discount ends on the next turn');

  const stone = fight(['strike'], 'hollow_imp');
  stone.s.energy = 5;
  const stoneUid = stone.s.nextUid++;
  stone.s.hand = [
    { uid: stone.s.nextUid++, cardId: 'dragon_shrine' },
    { uid: stoneUid, cardId: 'white_stone' },
  ];
  stone.s.draw = [
    { uid: 1, cardId: 'strike' },
    { uid: 2, cardId: 'ward' },
    { uid: 3, cardId: 'claw' },
  ];
  stone.s.discard = [];
  check(stone.play(0) === 'ok' && stone.choose(stoneUid) === true && stone.s.freeBlueEyes === 1, 'discarding White Stone makes the next Blue-Eyes free');
  stone.passChoice();
  stone.endTurn();
  stone.s.hand = [{ uid: stone.s.nextUid++, cardId: 'blue_eyes' }];
  stone.s.energy = 0;
  check(stone.costOf(lib.card('blue_eyes')) === 0 && stone.play(0, 0) === 'ok' && stone.s.units.some((u) => u?.unitId === 'blue_eyes') && stone.s.freeBlueEyes === 0 && stone.s.exhausted.some((c) => c.cardId === 'blue_eyes'), 'the next Blue-Eyes costs 0 and is still exhausted');

  const trade = fight(['strike'], 'hollow_imp');
  trade.s.energy = 5;
  trade.s.hand = [{ uid: 900, cardId: 'trade_in' }, { uid: 901, cardId: 'ward' }];
  trade.s.draw = [1, 2, 3, 4].map((n) => ({ uid: 910 + n, cardId: 'strike' }));
  trade.s.discard = [];
  check(trade.play(0) === 'ok' && trade.choice?.mode === 'discard' && trade.choose(901) && trade.s.hand.length === 2 && trade.s.discardedThisTurn, 'trade-in discards 1 and draws 2');
  const tradeEyes = fight(['strike'], 'hollow_imp');
  tradeEyes.s.energy = 5;
  tradeEyes.s.hand = [{ uid: 900, cardId: 'trade_in' }, { uid: 901, cardId: 'blue_eyes' }];
  tradeEyes.s.draw = [1, 2, 3, 4].map((n) => ({ uid: 910 + n, cardId: 'strike' }));
  tradeEyes.s.discard = [];
  check(tradeEyes.play(0) === 'ok' && tradeEyes.choose(901) && tradeEyes.s.hand.length === 3, 'trade-in draws 3 when a Blue-Eyes is discarded');
  check(lib.classPool('kiba').some((card) => card.id === 'trade_in') && !lib.classPool('yugi').some((card) => card.id === 'trade_in'), 'trade-in is only offered to Kaiba');

  const cry = fight(['strike'], 'hollow_imp');
  cry.s.energy = 10;
  check(cry.play(add(cry, 'silvers_cry')) === 'unmet', "silver's cry needs a lost Blue-Eyes or one in the discard");
  cry.s.hand = [];
  cry.play(add(cry, 'blue_eyes'), 0);
  cry.s.enemies[0].intent = { kind: 'hunt', amount: 12 };
  cry.endTurn();
  check(!cry.s.units.some((u) => u?.unitId === 'blue_eyes') && cry.s.blueEyesLost === 1, 'a destroyed Blue-Eyes is remembered for the combat');
  cry.s.energy = 10;
  check(cry.play(add(cry, 'silvers_cry')) === 'ok' && cry.s.units.some((u) => u?.unitId === 'blue_eyes' && u.health === 5 && u.maxHealth === 10) && cry.s.blueEyesLost === 0 && cry.s.exhausted.some((c) => c.cardId === 'silvers_cry'), "silver's cry returns the destroyed Blue-Eyes at 5 HP and exhausts");
  const cryDiscard = fight(['strike'], 'hollow_imp');
  cryDiscard.s.energy = 10;
  cryDiscard.s.discard = [{ uid: 950, cardId: 'blue_eyes' }];
  check(cryDiscard.play(add(cryDiscard, 'silvers_cry')) === 'ok' && cryDiscard.s.units.some((u) => u?.unitId === 'blue_eyes' && u.health === 10) && !cryDiscard.s.discard.some((c) => c.cardId === 'blue_eyes') && cryDiscard.s.exhausted.some((c) => c.uid === 950), "silver's cry summons from a Blue-Eyes card in the discard");

  const trio = fight(['strike'], 'hollow_imp', 'cinder_hound');
  trio.s.energy = 20;
  trio.s.enemies[0].health = 40;
  trio.s.enemies[1].health = 40;
  check(trio.play(add(trio, 'blue_eyes'), 0) === 'ok' && trio.play(add(trio, 'blue_eyes'), 0) === 'ok' && trio.play(add(trio, 'blue_eyes'), 1) === 'ok', 'three Blue-Eyes can share the field');
  check(trio.play(add(trio, 'burst_stream')) === 'ok' && trio.s.enemies[0].health === 28 && trio.s.enemies[1].health === 28 && trio.s.units.every((u) => !u?.rested), 'burst stream deals 12 to all with 3 Blue-Eyes, and they can still attack');
  check(trio.play(add(trio, 'ultimate_fusion')) === 'ok' && trio.s.units.filter(Boolean).length === 1 && trio.s.units.some((u) => u?.unitId === 'ultimate_dragon') && !trio.s.units.some((u) => u?.unitId === 'blue_eyes') && trio.s.exhausted.some((c) => c.cardId === 'ultimate_fusion'), 'ultimate fusion sacrifices 3 Blue-Eyes for Blue-Eyes Ultimate Dragon and exhausts');

  const scales = fight(['strike'], 'hollow_imp');
  scales.s.energy = 10;
  scales.play(add(scales, 'blue_eyes'), 0);
  scales.play(add(scales, 'scale_guard'));
  const guarded = scales.s.units.find((u) => u?.unitId === 'blue_eyes')!;
  scales.s.enemies[0].intent = { kind: 'attackUnits', amount: 6 };
  scales.endTurn();
  check(guarded.health === 8, 'Blue-Eyes block absorbs damage before health');

  const guardAll = fight(['strike'], 'hollow_imp');
  guardAll.s.units[0] = { uid: 90, unitId: 'azure_eyes', attack: 3, health: 12, maxHealth: 12, keywords: KW.Dragon, block: 0 };
  guardAll.s.units[1] = { uid: 91, unitId: 'maiden', attack: 2, health: 8, maxHealth: 8, keywords: KW.Mage, block: 0 };
  guardAll.s.energy = 10;
  guardAll.play(add(guardAll, 'scale_guard'));
  check(guardAll.s.units[0]!.block === 4 && guardAll.s.units[1]!.block === 0, 'scale guard shields every Dragon and nothing else');
}
{
  const c = fight(['magicians_navigation', 'magicians_navigation', 'dark_hole', 'strike', 'strike'], 'hollow_imp');
  c.s.draw.push({ uid: c.s.nextUid++, cardId: 'ward' });
  const playNamed = (id: string) => {
    c.s.energy = 4;
    const i = c.s.hand.findIndex((ci) => ci.cardId === id);
    return i < 0 ? 'missing' : c.play(i);
  };
  const beforeNav = c.s.hand.length;
  check(playNamed('magicians_navigation') === 'ok' && c.s.hand.length === beforeNav - 1, 'navigation summons without drawing');
  check(c.s.units.some((u) => u?.unitId === 'dark_magician'), 'navigation summons Dark Magician first');
  check(playNamed('magicians_navigation') === 'ok', 'navigation plays again');
  check(c.s.units.some((u) => u?.unitId === 'dark_magician_girl'), 'navigation summons Dark Magician Girl once Dark Magician is out');
  c.s.enemies[0].strength = 4; c.s.enemies[0].charged = true;
  const hp = c.s.enemies[0].health;
  check(playNamed('dark_hole') === 'ok', 'dark hole plays');
  check(c.s.enemies[0].strength === 0 && !c.s.enemies[0].charged && c.s.enemies[0].weak === 5 && c.s.enemies[0].health === hp - 8, 'dark hole weakens, strips buffs, and deals 8');
  check(c.s.units.filter(Boolean).length === 2, 'dark hole leaves your magicians in play');
  const third = fight(['magicians_navigation', 'magicians_navigation', 'magicians_navigation', 'strike', 'strike'], 'hollow_imp');
  third.s.energy = 9;
  const playNav = () => third.play(third.s.hand.findIndex((ci) => ci.cardId === 'magicians_navigation'));
  playNav(); playNav();
  const wounded = third.s.units.find((u) => u?.unitId === 'dark_magician')!;
  const other = third.s.units.find((u) => u?.unitId === 'dark_magician_girl')!;
  wounded.health = 3; other.health = 9;
  check(playNav() === 'ok' && third.s.units.filter(Boolean).length === 2 && wounded.block === 6 && other.block === 6 && wounded.health === 3, 'a third navigation gives both magicians 6 Block instead of a duplicate');
  const bare = fight(['dark_hole', 'strike', 'strike', 'strike', 'strike'], 'hollow_imp');
  bare.s.energy = 4;
  const before = bare.s.enemies[0].health;
  bare.play(bare.s.hand.findIndex((ci) => ci.cardId === 'dark_hole'));
  check(bare.s.enemies[0].health === before - 8 && bare.s.enemies[0].weak === 5 && bare.s.exhausted.some((ci) => ci.cardId === 'dark_hole'), 'dark hole still hits when no magicians are out, and exhausts');
}
{
  const play = (c: Combat, id: string, target = 0) => {
    c.s.energy = 9;
    const i = c.s.hand.findIndex((ci) => ci.cardId === id);
    return c.play(i, target);
  };
  const summon = (c: Combat, id: string) => {
    const d = lib.unit(id);
    const slot = c.freeSlot();
    c.s.units[slot] = { uid: c.s.nextUid++, unitId: id, attack: d.attack, health: d.health, maxHealth: d.health, keywords: d.keywords };
  };
  const swords = fight(['swords_of_revealing_light', 'strike', 'strike', 'strike', 'strike'], 'hollow_imp');
  check(play(swords, 'swords_of_revealing_light') === 'ok' && swords.s.block === 0 && swords.s.exhausted.some((ci) => ci.cardId === 'swords_of_revealing_light'), 'swords gives no block the turn it is played, and exhausts');
  for (const turn of [2, 3, 4]) {
    swords.endTurn();
    check(swords.s.turn === turn && swords.s.block === 5, `swords grants 5 block at the start of turn ${turn}`);
  }
  swords.endTurn();
  check(swords.s.turn === 5 && swords.s.block === 0, 'swords block ends after 3 turns');

  const dma = fight(['dark_magic_attack', 'dark_magic_attack', 'dark_magic_attack', 'strike', 'strike'], 'hollow_imp');
  dma.s.enemies[0].health = 50;
  check(play(dma, 'dark_magic_attack') === 'ok' && dma.s.enemies[0].health === 44, 'dark magic attack deals 6 alone');
  summon(dma, 'dark_magician');
  check(play(dma, 'dark_magic_attack') === 'ok' && dma.s.enemies[0].health === 32, 'dark magic attack deals 12 with Dark Magician');
  summon(dma, 'dark_magician_girl');
  check(play(dma, 'dark_magic_attack') === 'ok' && dma.s.enemies[0].health === 8, 'dark magic attack deals 24 with both magicians');

  const knives = fight(['thousand_knives', 'thousand_knives', 'strike', 'strike', 'strike'], 'hollow_imp', 'shade_archer');
  check(play(knives, 'thousand_knives', 0) === 'ok' && knives.s.enemies[0].health === 16 && knives.s.enemies[1].health === 16, 'thousand knives hits one enemy for 4');
  summon(knives, 'dark_magician');
  knives.events.length = 0;
  check(play(knives, 'thousand_knives', 0) === 'ok' && knives.s.enemies[0].health === 10 && knives.s.enemies[1].health === 13, 'thousand knives deals 6 to the target and 3 to the others with Dark Magician');
  const targetHits = knives.events.filter((e) => e.t === 'enemyDamaged' && e.uid === knives.s.enemies[0].uid);
  const otherHits = knives.events.filter((e) => e.t === 'enemyDamaged' && e.uid === knives.s.enemies[1].uid);
  check(targetHits.length === 1 && targetHits[0].t === 'enemyDamaged' && targetHits[0].amount === 6 && otherHits.length === 1 && otherHits[0].t === 'enemyDamaged' && otherHits[0].amount === 3, 'the chosen enemy takes one hit of 6, not the splash as well');

  const cylinder = fight(['magic_cylinder', 'strike', 'strike', 'strike', 'strike'], 'hollow_imp');
  cylinder.s.enemies[0].intent = { kind: 'attack', amount: 6 };
  check(play(cylinder, 'magic_cylinder') === 'ok' && cylinder.s.enemies[0].health === 14 && cylinder.s.block === 6, "magic cylinder gains 6 block and reflects the enemy's intended attack");
  const quiet = fight(['magic_cylinder', 'strike', 'strike', 'strike', 'strike'], 'hollow_imp');
  quiet.s.enemies[0].intent = { kind: 'block', amount: 5 };
  check(play(quiet, 'magic_cylinder') === 'ok' && quiet.s.enemies[0].health === 20 && quiet.s.block === 6, 'magic cylinder deals nothing when the enemy is not attacking');
  const capped = fight(['magic_cylinder', 'strike', 'strike', 'strike', 'strike'], 'grave_knight');
  capped.s.enemies[0].intent = { kind: 'attack', amount: 12 };
  check(play(capped, 'magic_cylinder') === 'ok' && capped.s.enemies[0].health === 52, 'magic cylinder reflects at most 10');
  const mirrored = fight(['strike', 'strike', 'strike', 'strike', 'strike'], 'hollow_imp');
  summon(mirrored, 'dark_magician');
  summon(mirrored, 'dark_magician_girl');
  mirrored.s.enemies[0].intent = { kind: 'attackUnits', amount: 6 };
  mirrored.endTurn();
  check(mirrored.s.lastDamageTaken === 6 && mirrored.s.hp === 50, 'two summons hit for 6 count as 6');
  const shared = fight(['strike', 'strike', 'strike', 'strike', 'strike'], 'hollow_imp', 'hollow_imp');
  summon(shared, 'dark_magician');
  summon(shared, 'dark_magician_girl');
  shared.s.enemies[0].intent = { kind: 'attack', amount: 6 };
  shared.s.enemies[1].intent = { kind: 'attackUnits', amount: 6 };
  shared.endTurn();
  check(shared.s.lastDamageTaken === 6 && shared.s.hp === 44, 'your damage and your summons\' damage are not added');

  const rod = fight(['strike'], 'hollow_imp');
  rod.s.energy = 5;
  rod.s.hand = [{ uid: rod.s.nextUid++, cardId: 'magicians_rod' }];
  rod.s.draw = [
    { uid: 10, cardId: 'dark_burn' },
    { uid: 1, cardId: 'swords_of_revealing_light' },
    { uid: 2, cardId: 'eternal_soul' },
    { uid: 3, cardId: 'dark_magic_attack' },
  ];
  rod.s.discard = [];
  check(rod.play(0) === 'ok' && rod.s.block === 4 && rod.choice?.cards.map((c) => c.cardId).join(',') === 'dark_magic_attack,eternal_soul,swords_of_revealing_light', 'magician rod shows the top 3 and still grants block');
  check(rod.choose(1) === false && rod.s.hand.length === 0, 'magician rod cannot take a card that is not a Dark Magician card');
  check(rod.choose(3) === true && rod.s.hand.some((ci) => ci.cardId === 'dark_magic_attack') && rod.s.draw.length === 3, 'magician rod adds the chosen Dark Magician card and shuffles the rest back');

  const burn = fight(['dark_burn', 'strike', 'strike', 'strike', 'strike'], 'shade_archer');
  burn.s.energy = 4;
  const burnIndex = burn.s.hand.findIndex((ci) => ci.cardId === 'dark_burn');
  check(burn.play(burnIndex, 0) === 'ok' && burn.s.enemies[0].health === 16, 'dark burning magic waits for the enemy turn');
  burn.endTurn();
  check(burn.s.enemies[0].health === 11, 'dark burning magic deals 5 on the enemy turn');
  burn.endTurn(); burn.endTurn();
  check(burn.s.enemies[0].health === 1, 'dark burning magic deals 5 on the third enemy turn');
  burn.endTurn();
  check(burn.s.enemies[0].health === 1, 'dark burning magic stops after 3 turns alone');

  const mage = (uid: number, unitId: string) => ({ uid, unitId, attack: 0, health: 99, maxHealth: 99, keywords: 0, block: 0 });
  const both = fight(['dark_burn', 'strike', 'strike', 'strike', 'strike'], 'cinder_hound', 'cinder_hound');
  both.s.energy = 4; both.s.hp = 999;
  both.s.units[0] = mage(60, 'dark_magician'); both.s.units[1] = mage(61, 'dark_magician_girl');
  const bothIndex = both.s.hand.findIndex((ci) => ci.cardId === 'dark_burn');
  check(both.wantsTarget(lib.card('dark_burn')) === false && both.play(bothIndex) === 'ok', 'with both magicians it needs no target');
  for (let t = 0; t < 5; t++) both.endTurn();
  check(both.s.enemies.every((e) => e.health === 6), 'with both magicians it burns every enemy for 5 over 4 turns');
}
{
  const yugi = lib.character('yugi');
  const duel = Combat.startDuel(lib, Array(10).fill('strike'), 75, 75, 3, {
    name: yugi.name, art: yugi.art, hp: yugi.maxHp, energy: yugi.energy ?? 4, deck: Array(10).fill('magicians_navigation'),
  }, new Rng(1));
  check(duel.s.enemies.length === 1 && !!duel.s.enemies[0].duelist && duel.s.enemies[0].health === 60 && duel.opponentHand() === 5, 'duel opens with yugi and his opening hand');
  duel.endTurn();
  const mag = duel.s.enemies.find((e) => e.unitId === 'dark_magician');
  const girl = duel.s.enemies.find((e) => e.unitId === 'dark_magician_girl');
  check(!!mag && !!girl && duel.s.phase === 'player', 'yugi summons both magicians from his deck');
  mag!.health = 6;
  duel.s.energy = 6;
  check(duel.play(0, duel.s.enemies.indexOf(mag!)) === 'ok' && mag!.health === 0 && duel.s.phase === 'player', 'defeating a magician does not win the duel');
  const yi = duel.s.enemies.findIndex((e) => e.duelist);
  const before = duel.s.enemies[yi].health;
  check(duel.play(0, yi) === 'ok' && duel.s.enemies[yi].health === before - 6, 'a strike hits yugi');
  duel.s.enemies[yi].health = 6;
  check(duel.play(0, yi) === 'ok' && duel.s.phase === 'won', 'defeating yugi wins the duel');

  const mirror = Combat.startDuel(lib, [...lib.character('kiba').starterDeck], 75, 75, 3, {
    name: yugi.name, art: yugi.art, hp: yugi.maxHp, energy: yugi.energy ?? 4, deck: [...yugi.starterDeck],
  }, new Rng(3));
  mirror.endTurn();
  check(mirror.s.phase === 'player' && mirror.events.some((e) => e.t === 'oppPlayed'), 'yugi plays a card from his own deck');
}
check(autoplay(Run.create(lib, 1234), 9) === autoplay(Run.create(lib, 1234), 9), 'run determinism');
{
  const r = Run.create(lib, 77); r.enter(r.reachable()[0]);
  const r2 = Run.load(lib, r.serialize());
  check(JSON.stringify(r2.s) === JSON.stringify(r.s), 'save round-trip');
}

let wins = 0, crashes = 0, rows = 0; const N = 2000;
for (let i = 0; i < N; i++) {
  try {
    const run = Run.create(lib, i * 7919 + 1);
    if (autoplay(run, i).endsWith('victory')) wins++;
    rows += run.s.current >= 0 ? run.s.map.nodes[run.s.current].row : 0;
  } catch (e) { crashes++; if (crashes < 3) console.log(e); }
}
check(crashes === 0, `fuzz crashes ${crashes}`);
console.log(`fuzz: ${N} runs, ${wins} bot wins (${(100 * wins / N).toFixed(1)}%), avg row ${(rows / N).toFixed(1)}`);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
