import * as Phaser from 'phaser';
import { SETS, SET_FALLBACK, STRIPS, hasSet, stripOrigin, tex } from '../render/art';
import { Combat as Engine, CombatEvent, EnemyState, MAX_UNITS, UnitState } from '../core/combat';
import { CardDef, kwList, needsAlly, needsTarget } from '../core/defs';
import { G, SPEEDS, getSpeedIndex, route, setSpeedIndex } from '../state';
import { characterArt, characterName } from '../core/run';
import { fightSceneFor, placeFightBackground } from '../render/backgrounds';
import { backdrop, bar, button, menuButton, CARD_H, CARD_W, cardReadout, cardView, COLORS, endTurnButton, floatText, handCard, HAND_H, HAND_W, heading, openCardChoice, openYesNo, PREVIEW_H, PREVIEW_W, tween, txt, wait, W, H } from '../ui';

type PileKind = 'discard' | 'exhausted' | 'graveyard';

const GROUND = 455;
const PLAYER_X = 140;
/**
 * Where summons stand. One summon stays on the ground.
 * Two or three step down a diagonal: back-left is farthest, front-right is closest.
 */
const FORMATIONS: { x: number; y: number; scale: number }[][] = [
  [{ x: 470, y: GROUND, scale: 1 }],
  [
    { x: 360, y: GROUND - 78, scale: 0.92 },
    { x: 560, y: GROUND, scale: 1.04 },
  ],
  [
    { x: 310, y: GROUND - 125, scale: 0.86 },
    { x: 455, y: GROUND - 62, scale: 0.97 },
    { x: 600, y: GROUND + 6, scale: 1.06 },
  ],
];

/** A unit, enemy or the player on screen. Display values are driven by events, not read from state. */
class Actor {
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  hpBar: ReturnType<typeof bar>;
  info: Phaser.GameObjects.Text;
  intent?: Phaser.GameObjects.Text;
  hp: number; maxHp: number; block = 0;
  set?: string;           // strip set name when using sprite strips
  baseScale: number;
  height: number;
  private blend?: Phaser.GameObjects.Sprite;
  private shadow!: Phaser.GameObjects.Ellipse;
  /** Body and frame-blend. Bobbing moves this, so the ghost stays stuck to the sprite. */
  private body: Phaser.GameObjects.Container;
  /** Extra size for a nearer summon. 1 keeps the authored scale. */
  private bodyMul = 1;

  constructor(readonly scene: Phaser.Scene, x: number, art: string, facingLeft: boolean, hp: number, maxHp: number, scaleMul = 1) {
    this.hp = hp; this.maxHp = maxHp;
    this.container = scene.add.container(x, GROUND);
    this.body = scene.add.container(0, 0);
    let key: string;
    let ox: number;
    let oy: number;
    if (SETS[art] && !hasSet(art)) art = SET_FALLBACK[art] ?? 'familiar';
    if (SETS[art]) {
      this.set = art;
      key = `${art}_idle`;
      [ox, oy] = stripOrigin(key);
      this.sprite = scene.add.sprite(0, 0, key, 0).setOrigin(ox, oy);
      this.baseScale = SETS[art].scale * scaleMul;
      this.sprite.play(key);
      this.blend = scene.add.sprite(0, 0, key, 0).setOrigin(ox, oy).setAlpha(0);
      this.attachBlend();
      this.height = STRIPS[key].meta.cellHeight * this.baseScale * 0.85;
    } else {
      key = 'cr_' + art;
      ox = 0.5; oy = 1;
      this.sprite = scene.add.sprite(0, 0, key).setOrigin(ox, oy);
      this.baseScale = scaleMul;
      this.height = this.sprite.height * this.baseScale;
      scene.tweens.add({ targets: this.body, y: -6, yoyo: true, repeat: -1, duration: 900 + Math.random() * 300, ease: 'Sine.easeInOut' });
    }
    this.sprite.setScale(this.baseScale).setFlipX(facingLeft);
    this.blend?.setScale(this.baseScale).setFlipX(facingLeft);
    this.shadow = scene.add.ellipse(0, 6, 140, 24, 0x05020c, 0.62);
    this.fitShadow();
    this.hpBar = bar(scene, 110, COLORS.hp);
    this.hpBar.setPosition(0, 26);
    this.info = txt(scene, 0, 44, '', 16, '#f5f0ff', { fontStyle: 'bold', strokeThickness: 3 }).setOrigin(0.5, 0);
    this.body.add([...(this.blend ? [this.blend] : []), this.sprite]);
    this.container.add([this.shadow, this.body, this.hpBar, this.info]);
    this.refresh();
  }

  private fitShadow() {
    const w = Math.max(110, Math.abs(this.sprite.displayWidth) * 0.72);
    this.shadow.setSize(w, Math.max(22, w * 0.14));
  }

  /** Dissolve into the next strip frame so a 4-frame cycle doesn't pop. */
  private attachBlend() {
    let prev: string | number = this.sprite.frame.name;
    this.sprite.on(Phaser.Animations.Events.ANIMATION_UPDATE, () => {
      const ghost = this.blend;
      if (!ghost?.active || !this.sprite.active) return;
      // Idle frames stay crisp. Crossfading them stacks two poses and reads as a shake.
      if (this.sprite.anims.currentAnim?.key.endsWith('_idle')) {
        ghost.setAlpha(0);
        prev = this.sprite.frame.name;
        return;
      }
      ghost.setTexture(this.sprite.texture.key, prev);
      ghost.setOrigin(this.sprite.originX, this.sprite.originY);
      ghost.setScale(this.sprite.scaleX, this.sprite.scaleY);
      ghost.setFlipX(this.sprite.flipX);
      ghost.setAlpha(0.8);
      const fps = this.sprite.anims.currentAnim?.frameRate || 8;
      const scale = this.scene.anims.globalTimeScale || 1;
      const fade = Math.min(160, (1000 / fps / scale) * 0.7);
      this.scene.tweens.killTweensOf(ghost);
      this.scene.tweens.add({ targets: ghost, alpha: 0, duration: fade, ease: 'Sine.easeOut' });
      prev = this.sprite.frame.name;
    });
  }

  /** Fading copy left behind a moving body or bolt. */
  trail() {
    const m = this.sprite.getWorldTransformMatrix();
    const img = this.scene.add.image(m.tx, m.ty, this.sprite.texture.key, this.sprite.frame.name)
      .setOrigin(this.sprite.originX, this.sprite.originY)
      .setScale(this.sprite.scaleX, this.sprite.scaleY)
      .setFlipX(this.sprite.flipX)
      .setAlpha(0.35)
      .setDepth(2);
    this.scene.tweens.add({ targets: img, alpha: 0, duration: 160, ease: 'Sine.easeOut', onComplete: () => img.destroy() });
  }

  refresh() { this.hpBar.set(this.hp, this.maxHp, this.block); }

  /** Scale the body only. The health bar stays the same size at the feet. */
  setBodyScale(mul: number) {
    this.bodyMul = mul;
    const s = this.baseScale * mul;
    const flip = this.sprite.flipX;
    this.sprite.setScale(s).setFlipX(flip);
    this.blend?.setScale(s).setFlipX(flip);
    this.fitShadow();
    if (this.info.originY === 1) this.info.setY(-this.height * mul - 8);
    if (this.intent) this.intent.setY(-this.height * mul - 30);
  }

  async play(anim: 'attack' | 'cast' | 'hurt' | 'death' | 'summon', maxMs = 900) {
    if (!this.set) return;
    const a = SETS[this.set].anims[anim];
    if (!a) return;
    const key = `${this.set}_${a}`;
    if (!this.scene.anims.exists(key)) return;
    const [ox, oy] = stripOrigin(key);
    this.sprite.setOrigin(ox, oy).play(key);
    await new Promise<void>((res) => {
      const done = () => res();
      this.sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, done);
      this.scene.time.delayedCall(maxMs, done);
    });
    if (anim !== 'death' && this.sprite.active) {
      const idle = `${this.set}_idle`; const [ix, iy] = stripOrigin(idle);
      this.sprite.setOrigin(ix, iy).play(idle);
    }
  }

  flash() {
    this.sprite.setTintFill(0xffffff);
    this.scene.time.delayedCall(70, () => this.sprite.active && this.sprite.setTint(0xffb4b4));
    this.scene.time.delayedCall(180, () => this.sprite.active && this.sprite.clearTint());
    const s = this.baseScale * this.bodyMul;
    this.scene.tweens.add({ targets: this.sprite, scaleX: s * 1.06, scaleY: s * 0.94, duration: 110, yoyo: true, ease: 'Sine.easeInOut',
      onComplete: () => { if (this.sprite.active) this.sprite.setScale(s); } });
  }

  /** Planted wind-up, a fast step, then a soft return. */
  async lunge(dir: number, dist = 56) {
    const home = this.container.x;
    this.scene.tweens.killTweensOf(this.container);
    this.container.x = home;
    await tween(this.scene, { targets: this.container, x: home - dir * 14, duration: 90, ease: 'Sine.easeOut' });
    const echoes = this.scene.time.addEvent({ delay: 28, repeat: 3, callback: () => this.trail() });
    await tween(this.scene, { targets: this.container, x: home + dir * dist, duration: 100, ease: 'Cubic.easeIn' });
    echoes.remove(false);
    await wait(this.scene, 40);
    await tween(this.scene, { targets: this.container, x: home, duration: 200, ease: 'Sine.easeOut' });
  }

  /** Small lean back as a spell leaves the hand. Not awaited. */
  sway(dir: number) {
    const home = this.container.x;
    this.scene.tweens.killTweensOf(this.container);
    this.container.x = home;
    this.scene.tweens.add({ targets: this.container, x: home - dir * 12, duration: 120, yoyo: true, hold: 40, ease: 'Sine.easeInOut' });
  }

  async die() {
    await this.play('death', 1100);
    // disintegrate: scatter particles, fade out
    const p = this.scene.add.particles(this.container.x, GROUND - this.height / 2, 'dot', {
      speed: { min: 40, max: 180 }, scale: { start: 0.5, end: 0 }, lifespan: 700, quantity: 30, emitting: false,
      tint: [0xc4b5fd, 0x93c5fd, 0xffffff], blendMode: 'ADD',
    });
    p.explode(30);
    this.scene.time.delayedCall(900, () => p.destroy());
    await tween(this.scene, { targets: this.container, alpha: 0, duration: 460, ease: 'Sine.easeIn' });
    this.container.destroy();
  }

  get top() { return GROUND - this.height - 10; }
}

export class CombatScene extends Phaser.Scene {
  private engine!: Engine;
  private player!: Actor;
  private slotMarks: Phaser.GameObjects.Ellipse[] = [];
  private units = new Map<number, Actor>();
  private enemies = new Map<number, Actor>();
  private hand: Phaser.GameObjects.Container[] = [];
  private handHover: number | null = null;
  private previewLayer: Phaser.GameObjects.Container | null = null;
  private previewUid: number | null = null;
  /** The open reading copy came from a tap, so it carries Use / Cancel and stays until one is pressed. */
  private previewTouch = false;
  private previewShow?: Phaser.Time.TimerEvent;
  private previewHide?: Phaser.Time.TimerEvent;
  private handScroll = 0;
  private handOverflow = 0;
  private busy = false;
  private targeting: number | null = null;
  private aim: 'enemy' | 'ally' | 'attack' | null = null;
  /** End of turn: summons still waiting for the player to pick their target, and the picks so far (summon uid to enemy uid). */
  private attackQueue: UnitState[] = [];
  private attackPicks: Record<number, number> = {};
  private replaceWait: (() => void) | null = null;
  private arrow!: Phaser.GameObjects.Graphics;
  private energyText!: Phaser.GameObjects.Text;
  private drawLabel!: Phaser.GameObjects.Text;
  private discardLabel!: Phaser.GameObjects.Text;
  private exhaustLabel!: Phaser.GameObjects.Text;
  private graveLabel!: Phaser.GameObjects.Text;
  private pileLayer: Phaser.GameObjects.Container | null = null;
  private pileCards: Phaser.GameObjects.Container | null = null;
  private pileKind: PileKind | null = null;
  private pileMaxScroll = 0;
  private pilePreview: Phaser.GameObjects.Container | null = null;
  private pilePreviewCard: Phaser.GameObjects.Container | null = null;
  private pilePreviewShow?: Phaser.Time.TimerEvent;
  private pilePreviewHide?: Phaser.Time.TimerEvent;
  private endBtn!: ReturnType<typeof endTurnButton>;
  private hint!: Phaser.GameObjects.Text;
  /** Backs out of picking a target. Phones have no right-click or Esc. */
  private cancelBtn!: ReturnType<typeof button>;
  private dispEnergy = 0;
  private speed = 0.65;

  constructor() { super('Combat'); }

  create() {
    this.units.clear(); this.enemies.clear(); this.hand = []; this.slotMarks = []; this.busy = false; this.targeting = null; this.aim = null; this.replaceWait = null;
    this.engine = G.run!.combat!;
    const s = this.engine.s;
    const run = G.run!.s;
    const sceneArt = fightSceneFor(run.seed, run.current);
    if (this.textures.exists('bg_' + sceneArt.id)) placeFightBackground(this, sceneArt.id);
    else backdrop(this, 0x241a4d, 0x0a0814);

    for (let i = 0; i < 3; i++) this.slotMarks.push(this.add.ellipse(0, 0, 120, 22).setStrokeStyle(2, 0x6d5fa8, 0.5).setVisible(false));

    const art = characterArt(G.content, G.run!.s);
    this.player = new Actor(this, PLAYER_X, art, false, s.hp, s.maxHp);
    this.player.info.setText(`You: ${characterName(G.content, G.run!.s)}`);
    const alive = s.enemies.filter((e) => e.health > 0 && !e.duelist);
    const spots = this.monsterSpots(alive.length);
    s.enemies.forEach((e) => {
      if (e.duelist) { this.placeEnemy(e, 1140, GROUND, 1); return; }
      const spotIndex = alive.findIndex((x) => x.uid === e.uid);
      const spot = spots[spotIndex] ?? { x: 1000, y: GROUND, scale: 1 };
      const a = this.placeEnemy(e, spot.x, spot.y, spot.scale);
      a.container.setDepth(40 + Math.max(0, spotIndex));
    });

    // HUD
    const orb = this.add.graphics();
    orb.fillStyle(COLORS.energy, 1).fillCircle(70, 540, 38).lineStyle(4, 0xe9d5ff, 0.9).strokeCircle(70, 540, 38);
    this.energyText = txt(this, 70, 540, '', 30, '#f5f0ff', { fontStyle: 'bold', strokeThickness: 3 }).setOrigin(0.5);
    heading(this, 70, 590, 'Energy', 16, '#e4d8ff', { strokeThickness: 2 }).setOrigin(0.5);
    this.drawLabel = txt(this, 20, H - 36, '', 17, '#e4dcff', { fontStyle: 'bold', strokeThickness: 3 });
    this.discardLabel = this.pileLabel('discard');
    this.exhaustLabel = this.pileLabel('exhausted');
    this.graveLabel = this.pileLabel('graveyard');
    const handScale = Math.min(1.05, (W - 430) / (5 * HAND_W + 64));
    const handY = (H - 46) - (HAND_H * handScale) / 2;
    this.endBtn = endTurnButton(this, W - 96, handY + 8, () => this.onEndTurn());
    this.hint = txt(this, W / 2, 24, '', 20, '#fde68a').setOrigin(0.5, 0);
    this.cancelBtn = button(this, W / 2, 82, 'Cancel', () => this.cancelTarget(), 150, 46, 0x3f3f46);
    this.cancelBtn.setDepth(1500).setVisible(false);
    menuButton(this);
    // One clock for poses, bolts, and hits, so a wind-up still lines up with the release.
    let si = getSpeedIndex();
    const applySpeed = () => {
      this.speed = SPEEDS[si].value;
      this.time.timeScale = this.speed;
      this.tweens.timeScale = this.speed;
      this.anims.globalTimeScale = this.speed;
    };
    applySpeed();
    const speedBtn = button(this, W - 210, 28, `Speed: ${SPEEDS[si].label}`, () => {
      si = (si + 1) % SPEEDS.length; setSpeedIndex(si); applySpeed(); speedBtn.setLabel(`Speed: ${SPEEDS[si].label}`);
    }, 150, 40, 0x3f3f46);
    this.events.once('shutdown', () => {
      this.anims.globalTimeScale = 1;
      this.previewShow?.remove(false);
      this.previewHide?.remove(false);
      this.previewLayer?.destroy();
      this.previewLayer = null;
      this.previewUid = null;
      this.previewTouch = false;
      this.closePile();
    });
    this.arrow = this.add.graphics().setDepth(900);
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.drawArrow(p));
    this.input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, dx: number, dy: number) => {
      if (this.pileCards) {
        this.hidePilePreview();
        this.pileCards.y = Phaser.Math.Clamp(this.pileCards.y - dy, -this.pileMaxScroll, 0);
        return;
      }
      if (this.handOverflow <= 0) return;
      const over = this.hand.some((c) => c.getBounds().contains(p.worldX, p.worldY));
      if (!over) return;
      this.handScroll = Phaser.Math.Clamp(this.handScroll + (dx || dy), 0, this.handOverflow);
      this.layoutHand();
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.pileLayer) return;
      if (p.rightButtonDown()) this.cancelTarget();
      if (!this.previewLayer) return;
      const overPreview = this.previewLayer.getBounds().contains(p.worldX, p.worldY);
      const overCard = this.hand.some((c) => c.getBounds().contains(p.worldX, p.worldY));
      if (!overPreview && !overCard) this.hidePreview();
    });
    this.input.keyboard?.on('keydown-ESC', () => { if (!this.closePile()) this.cancelTarget(); });
    this.input.keyboard?.on('keydown-E', () => { if (!this.pileLayer) this.onEndTurn(); });
    this.input.mouse?.disableContextMenu();

    this.dispEnergy = s.energy;
    this.engine.events.length = 0; // opening draw is shown by layoutHand
    this.refreshHud();
    this.layoutHand(true);
    this.refreshIntents();
    this.banner(`Turn ${s.turn}`);
  }

  // ---------------------------------------------------------------- input
  private onCardClicked(i: number) {
    if (this.busy || this.aim === 'attack') return;
    const ci = this.engine.s.hand[i];
    const d = this.engine.cardDef(ci);
    const why = this.engine.canPlay(i);
    if (why !== 'ok' && why !== 'needsReplace') {
      const gate = d.effects.find((e) => e.minCount);
      const req = d.effects.find((e) => e.requires)?.requires;
      const unmet = gate ? `Need ${gate.minCount} ${G.content.unit(gate.unitId ?? '').name}`
        : req ? `Need ${req.map((id) => G.content.unit(id).name).join(' and ')}`
        : d.effects.some((e) => e.kind === 'revive') ? 'No Blue-Eyes to return'
        : d.effects.some((e) => e.kind === 'reborn') ? 'No monster in your Graveyard can be summoned right now'
        : d.effects.some((e) => e.kind === 'loseHp') ? 'Not enough HP'
        : needsAlly(d) ? 'Needs a summon on the field'
        : d.effects.some((e) => e.unitIds) ? 'Need a Blue-Eyes or Maiden' : 'Cannot play';
      floatText(this, this.hand[i].x, this.hand[i].y - 120, why === 'noEnergy' ? 'Not enough energy' : why === 'noSlot' ? 'No free summon slot' : why === 'duplicate' ? 'Already on the field' : why === 'unmet' ? unmet : 'Cannot play', '#fca5a5', 20);
      return;
    }
    if (why === 'needsReplace') {
      this.targeting = i;
      this.aim = 'ally';
      this.aimHint('Choose a summon to replace', 'cancel');
      this.markAllies(true);
      this.layoutHand();
      return;
    }
    if (needsAlly(d)) {
      const filled = this.engine.s.units.flatMap((u, slot) => (u ? [slot] : []));
      if (filled.length === 1) { this.commit(() => this.engine.play(i, -1, filled[0]), i); return; }
      this.targeting = i;
      this.aim = 'ally';
      this.aimHint('Choose a summon', 'cancel');
      this.markAllies(true);
      this.layoutHand();
      return;
    }
    if (this.engine.wantsTarget(d)) {
      const alive = this.engine.s.enemies.filter((e) => e.health > 0);
      if (alive.length === 1) { this.commit(() => this.engine.play(i, this.engine.s.enemies.indexOf(alive[0])), i); return; }
      this.targeting = i;
      this.aim = 'enemy';
      this.aimHint('Choose a target', 'cancel');
      this.layoutHand();
      return;
    }
    this.commit(() => this.engine.play(i), i);
  }

  private onEnemyClicked(enemyIndex: number) {
    if (this.busy) return;
    if (this.aim === 'attack') {
      const u = this.attackQueue[0];
      const e = this.engine.s.enemies[enemyIndex];
      if (!u || !e || e.health <= 0) return;
      if (!this.engine.canReach(u, e)) {
        const a = this.enemies.get(e.uid);
        if (a) floatText(this, a.container.x, a.container.y - 160, 'Out of reach (Flying)', '#fca5a5', 20);
        return;
      }
      this.attackPicks[u.uid] = e.uid;
      this.attackQueue.shift();
      this.promptAttack();
      return;
    }
    if (this.targeting === null || this.aim !== 'enemy') return;
    const i = this.targeting;
    this.cancelTarget();
    this.commit(() => this.engine.play(i, enemyIndex), i);
  }

  private onUnitClicked(slot: number) {
    if (this.engine.choice?.mode === 'replace') {
      if (!this.engine.chooseReplacement(slot)) return;
      this.finishReplace();
      return;
    }
    if (this.busy || this.targeting === null || this.aim !== 'ally') return;
    const i = this.targeting;
    this.cancelTarget();
    this.commit(() => this.engine.play(i, -1, slot), i);
  }

  private aimingAlly() { return this.aim === 'ally' || this.engine.choice?.mode === 'replace'; }

  private markAllies(on: boolean) {
    for (const u of this.engine.s.units) {
      if (!u) continue;
      const a = this.units.get(u.uid);
      if (!a) continue;
      if (on) a.sprite.setTint(0xffd27a);
      else a.sprite.clearTint();
    }
  }

  /** A pick-something prompt, with a button for backing out that works without a mouse or keyboard. */
  private aimHint(text: string, action: 'cancel' | 'go back' | 'skip') {
    const touch = matchMedia('(pointer: coarse)').matches;
    this.hint.setText(touch ? text : `${text} (right-click or Esc to ${action})`);
    this.cancelBtn.setLabel(action === 'go back' ? 'Back' : action === 'skip' ? 'Skip' : 'Cancel').setVisible(true);
  }

  private finishReplace() {
    const done = this.replaceWait;
    this.replaceWait = null;
    this.hint.setText('');
    this.cancelBtn.setVisible(false);
    this.markAllies(false);
    done?.();
  }

  private cancelTarget() {
    if (this.replaceWait) {
      this.engine.passChoice();
      this.finishReplace();
      return;
    }
    this.targeting = null;
    this.aim = null;
    this.attackQueue = [];
    this.attackPicks = {};
    this.hint.setText('');
    this.cancelBtn.setVisible(false);
    this.arrow.clear();
    this.markAllies(false);
    this.layoutHand();
  }

  private drawArrow(p: Phaser.Input.Pointer) {
    this.arrow.clear();
    let sx: number, sy: number;
    if (this.aim === 'attack') {
      const a = this.attackQueue[0] && this.units.get(this.attackQueue[0].uid);
      if (!a) return;
      const b = a.sprite.getBounds();
      sx = b.centerX; sy = b.top + b.height * 0.35;
    } else {
      if (this.targeting === null) return;
      const c = this.hand[this.targeting];
      if (!c) return;
      sx = c.x; sy = c.y - (HAND_H * c.scaleY) / 2;
    }
    const cx = (sx + p.worldX) / 2, cy = Math.min(sy, p.worldY) - 120;
    const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(sx, sy), new Phaser.Math.Vector2(cx, cy), new Phaser.Math.Vector2(p.worldX, p.worldY));
    const pts = curve.getPoints(20);
    pts.forEach((pt, k) => this.arrow.fillStyle(0xfde68a, 0.4 + 0.6 * k / pts.length).fillCircle(pt.x, pt.y, 3 + 5 * k / pts.length));
  }

  /**
   * Before the turn ends, the player picks a target for each attacking summon, left to right.
   * A summon that can only reach one enemy is skipped. Esc or right-click goes back to the turn.
   */
  private onEndTurn() {
    if (this.busy || this.engine.s.phase !== 'player' || this.aim === 'attack') return;
    this.cancelTarget();
    const s = this.engine.s;
    this.attackQueue = this.engine.attackers().filter((u) => s.enemies.filter((e) => this.engine.canReach(u, e)).length > 1);
    if (!this.attackQueue.length) { this.commit(() => this.engine.endTurn()); return; }
    this.attackPicks = {};
    this.aim = 'attack';
    this.promptAttack();
  }

  private promptAttack() {
    this.markAllies(false);
    const u = this.attackQueue[0];
    if (!u) {
      const picks = this.attackPicks;
      this.cancelTarget();
      this.commit(() => this.engine.endTurn(picks));
      return;
    }
    this.units.get(u.uid)?.sprite.setTint(0xffd27a);
    this.aimHint(`Choose who ${G.content.unit(u.unitId).name} attacks`, 'go back');
    this.drawArrow(this.input.activePointer);
  }

  /** Runs a rules command, then plays its events. */
  private async commit(cmd: () => unknown, playedHandIndex = -1) {
    this.busy = true;
    this.endBtn.setEnabled(false);
    const playedCard = playedHandIndex >= 0 ? this.hand[playedHandIndex] : null;
    try {
      cmd();
      const events = this.engine.events.splice(0);
      if (playedCard) {
        this.hand.splice(playedHandIndex, 1);
        this.tweens.killTweensOf(playedCard);
        this.tweens.add({
          targets: playedCard, x: W / 2, y: 290, scale: 1.08, duration: 280, ease: 'Cubic.easeOut',
          onComplete: () => this.tweens.add({
            targets: playedCard, y: 250, alpha: 0, duration: 240, ease: 'Sine.easeIn',
            onComplete: () => playedCard.destroy(),
          }),
        });
        this.layoutHand();
      }
      await this.playEvents(events);
      while (this.engine.choice) {
        await this.presentChoice();
        await this.playEvents(this.engine.events.splice(0));
        this.layoutHand();
      }
      if (G.run!.exhibition && this.engine.s.phase !== 'player') {
        await wait(this, 600);
        this.scene.start('Title');
        return;
      }
      G.run!.afterCombat();
      if (G.run!.s.phase !== 'combat') {
        await wait(this, 500);
        route(this);
        return;
      }
    } finally {
      if (this.scene.isActive() && G.run?.s.phase === 'combat') {
        this.busy = false;
        this.endBtn.setEnabled(true);
        this.refreshIntents();
        this.refreshHud();
        this.layoutHand();
      }
    }
  }

  // ---------------------------------------------------------------- event playback
  private actor(uid: number): Actor | undefined { return this.units.get(uid) ?? this.enemies.get(uid); }

  private async playEvents(events: CombatEvent[]) {
    let drewThisBatch = false;
    for (const ev of events) {
      switch (ev.t) {
        case 'cardPlayed': {
          const d = G.content.card(ev.cardId);
          const target = ev.target ? this.actor(ev.target) : undefined;
          if (d.id === 'dark_magic_attack') { await this.darkMagicAttack(); break; }
          if (d.type === 'summon' || d.type === 'mage') { void this.player.play('cast'); this.player.sway(1); await wait(this, 150); break; }
          const dmg = d.effects.some((e) => e.kind === 'damage');
          void this.player.play('cast');
          this.player.sway(1);
          if (dmg) {
            const targets = target ? [target] : [...this.enemies.values()];
            const pArt = characterArt(G.content, G.run!.s);
            await wait(this, pArt === 'hex_apprentice' ? 80 : 150);
            if (pArt === 'hex_apprentice') { await Promise.all(targets.map((t) => this.pillarFx(t))); break; }
            const wyrm = pArt === 'white_dragon' || pArt === 'kiba';
            await Promise.all(targets.map((t) => this.projectile(this.player.container.x + (wyrm ? 90 : 40), GROUND - (wyrm ? 90 : 70), t,
              wyrm ? 'white_dragon_projectile' : 'dark_mage_projectile')));
          } else await wait(this, 200);
          break;
        }
        case 'energy': this.dispEnergy = ev.value; this.refreshHud(); break;
        case 'playerBlock': {
          const gained = ev.value > this.player.block;
          this.player.block = ev.value; this.player.refresh();
          if (gained) { floatText(this, PLAYER_X, GROUND - 120, `+Block`, '#93c5fd', 22); await wait(this, 120); }
          break;
        }
        case 'playerDamaged':
          this.player.hp -= ev.amount; this.player.refresh();
          if (ev.amount > 0) { this.player.flash(); void this.player.play('hurt'); this.cameras.main.shake(70, 0.0014); this.impact(PLAYER_X + 30, GROUND - 90, 0xfca5a5); floatText(this, PLAYER_X, GROUND - 120, `-${ev.amount}`, '#f87171', 34); await wait(this, 50); }
          else { this.impact(PLAYER_X + 30, GROUND - 90, 0x93c5fd); floatText(this, PLAYER_X, GROUND - 120, 'Blocked', '#93c5fd', 26); }
          break;
        case 'playerHealed': this.player.hp += ev.amount; this.player.refresh(); floatText(this, PLAYER_X, GROUND - 120, `+${ev.amount}`, '#86efac'); break;
        case 'unitSummoned': await this.summon(ev.uid, ev.unitId, ev.slot); break;
        case 'unitAttacked': {
          const a = this.units.get(ev.uid); const t = this.enemies.get(ev.target);
          if (!a || !t) break;
          void a.play('attack');
          if (a.set === 'white_dragon' || a.set === 'azure_eyes') {
            await wait(this, 160);
            await this.projectile(a.container.x + 60, GROUND - 90, t, 'white_dragon_projectile');
          } else if (a.set === 'ultimate_dragon') {
            await wait(this, 250);
            await this.projectile(a.container.x + 120, GROUND - 150, t, 'white_dragon_projectile');
          } else await a.lunge(1, a.set ? 46 : 70);
          break;
        }
        case 'enemyActed': {
          const a = this.enemies.get(ev.uid);
          if (!a) break;
          if (ev.kind === 'attack' || ev.kind === 'attackUnits' || ev.kind === 'sweep' || ev.kind === 'hunt') { void a.play('attack'); await a.lunge(-1, a.set ? 48 : 78); }
          else {
            const word = ev.kind === 'block' ? 'Shield up' : ev.kind === 'buff' ? 'Empowered!' : 'Charging…';
            floatText(this, a.container.x, a.top, word, '#fde68a', 22);
            await wait(this, 350);
          }
          break;
        }
        case 'unitBlock': {
          const a = this.units.get(ev.uid);
          if (a) { a.block = ev.value; a.refresh(); }
          break;
        }
        case 'enemyDamaged': case 'unitDamaged': {
          const a = this.actor(ev.uid);
          if (!a) break;
          a.hp -= ev.amount; a.refresh();
          if (ev.amount > 0) { a.flash(); void a.play('hurt'); this.impact(a.container.x, a.top + 30, 0xfca5a5); floatText(this, a.container.x, a.top, `-${ev.amount}`, '#f87171', 32); await wait(this, 50); }
          else { this.impact(a.container.x, a.top + 30, 0x93c5fd); floatText(this, a.container.x, a.top, 'Blocked', '#93c5fd', 24); }
          break;
        }
        case 'oppTurn': this.banner("Yugi's turn"); break;
        case 'oppPlayed': {
          const a = this.enemies.get(ev.uid);
          const d = G.content.card(ev.cardId);
          if (a) { void a.play('cast'); a.sway(-1); floatText(this, a.container.x, a.top, d.name, '#fde68a', 20); }
          this.hint.setText(`Yugi plays ${d.name}`);
          await wait(this, 420);
          break;
        }
        case 'enemySummoned': await this.summonEnemy(ev.uid); break;
        case 'enemyHealed': {
          const healed = this.enemies.get(ev.uid);
          if (healed && ev.amount) { healed.hp += ev.amount; healed.refresh(); floatText(this, healed.container.x, healed.top, `+${ev.amount}`, '#86efac', 24); }
          break;
        }
        case 'enemyDispelled': { const a = this.enemies.get(ev.uid); if (a) floatText(this, a.container.x, a.top, 'Buffs removed', '#c4b5fd', 22); break; }
        case 'enemyBlock': { const a = this.enemies.get(ev.uid); if (a) { a.block = ev.value; a.refresh(); } break; }
        case 'enemyBuffed': case 'enemyCharged': case 'enemyWeakened': case 'intentSet': break;
        case 'unitHealed': { const a = this.units.get(ev.uid); if (a) { a.hp += ev.amount; a.refresh(); if (ev.amount) floatText(this, a.container.x, a.top, `+${ev.amount}`, '#86efac', 24); } break; }
        case 'unitBuffed': { const a = this.units.get(ev.uid); if (a) { this.unitInfo(a, ev.uid); floatText(this, a.container.x, a.top, `⚔${ev.attack}`, '#fdba74', 24); } await wait(this, 80); break; }
        case 'attackCancelled': {
          const a = this.units.get(ev.uid);
          if (a) { this.impact(a.container.x, GROUND - 40, 0xfde68a); floatText(this, a.container.x, a.top, 'Cancelled!', '#fde68a', 26); await wait(this, 260); }
          break;
        }
        case 'unitDied': {
          const a = this.units.get(ev.uid);
          this.units.delete(ev.uid);
          const layout = this.layoutSummons();
          if (a) await a.die();
          await layout;
          break;
        }
        case 'enemyDied': {
          const a = this.enemies.get(ev.uid);
          this.enemies.delete(ev.uid);
          const layout = this.layoutEnemies();
          if (a) await a.die();
          await layout;
          break;
        }
        case 'turnStarted': this.hint.setText(''); this.banner(`Turn ${ev.turn}`); break;
        case 'shuffled': floatText(this, 80, H - 70, 'Shuffled', '#c4b5fd', 18); break;
        case 'cardDrawn': drewThisBatch = true; break;
        case 'won': this.banner('Victory!', '#86efac'); await wait(this, 600); break;
        case 'lost': this.banner('Defeated…', '#f87171'); await wait(this, 900); break;
        default: break;
      }
    }
    if (drewThisBatch) { this.layoutHand(true); await wait(this, 250); }
  }

  /**
   * Dark Magic Attack: Yugi swings alone, Dark Magician swings once he is out,
   * and both magicians swing when Dark Magician Girl is out too.
   */
  private async darkMagicAttack() {
    const units = this.engine.s.units.filter((u): u is UnitState => !!u);
    const magician = units.find((u) => u.unitId === 'dark_magician');
    const girl = units.find((u) => u.unitId === 'dark_magician_girl');
    const swing = async (actor: Actor) => {
      void actor.play('attack');
      await actor.lunge(1, actor.set ? 46 : 70);
    };
    if (magician && girl) {
      const pair = [this.units.get(magician.uid), this.units.get(girl.uid)].filter((a): a is Actor => !!a);
      for (const actor of pair) await swing(actor);
      return;
    }
    if (magician) {
      const actor = this.units.get(magician.uid);
      if (actor) { await swing(actor); return; }
    }
    void this.player.play('attack');
    await this.player.lunge(1, this.player.set ? 46 : 70);
  }

  private async projectile(x: number, y: number, target: Actor, key: string) {
    const k = tex(this, key);
    const frames = k === key ? STRIPS[key]?.meta.frames ?? 1 : 1;
    const spr = this.add.sprite(x, y, k, 0).setScale(0.8).setDepth(500).setBlendMode(Phaser.BlendModes.ADD);
    if (target.container.x < x) spr.setFlipX(true);
    const destX = target.container.x;
    const destY = GROUND - target.height * 0.55;
    try {
      if (frames > 1) await this.playFrames(spr, 0, Math.max(0, Math.floor(frames / 2) - 1), 18);
      spr.setFrame(Math.min(frames - 1, Math.max(0, Math.floor(frames / 2))));
      let last = -999;
      await tween(this, {
        targets: spr, x: destX, y: destY, duration: 240, ease: 'Cubic.easeIn',
        onUpdate: () => {
          const now = this.time.now;
          if (now - last < 70 || !spr.active) return;
          last = now;
          const g = this.add.image(spr.x, spr.y, spr.texture.key, spr.frame.name)
            .setScale(spr.scaleX * 0.9, spr.scaleY * 0.9).setFlipX(spr.flipX).setAlpha(0.28)
            .setBlendMode(Phaser.BlendModes.ADD).setDepth(499);
          this.tweens.add({ targets: g, alpha: 0, duration: 140, ease: 'Sine.easeOut', onComplete: () => g.destroy() });
        },
      });
      if (frames > 1) spr.setFrame(frames - 1);
      this.impact(destX, destY);
      await tween(this, { targets: spr, alpha: 0, duration: 90, ease: 'Sine.easeIn' });
    } finally {
      spr.destroy();
    }
  }

  /** Step a bolt through its charge frames, dissolving each one into the next. */
  private async playFrames(spr: Phaser.GameObjects.Sprite, from: number, to: number, fps: number) {
    const step = 1000 / fps;
    for (let f = from; f <= to; f++) {
      if (!spr.active) return;
      if (f > from) {
        const ghost = this.add.image(spr.x, spr.y, spr.texture.key, f - 1)
          .setScale(spr.scaleX, spr.scaleY).setFlipX(spr.flipX).setAlpha(0.75)
          .setBlendMode(spr.blendMode).setDepth(spr.depth);
        this.tweens.add({ targets: ghost, alpha: 0, duration: step * 0.8, ease: 'Sine.easeOut', onComplete: () => ghost.destroy() });
      }
      spr.setFrame(f);
      if (f < to) await wait(this, step);
    }
  }

  /** Soft ring and sparks where a hit or a block lands. */
  private impact(x: number, y: number, color = 0xe9d5ff) {
    const ring = this.add.circle(x, y, 10, color, 0.8).setDepth(510).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: ring, scale: 3.4, alpha: 0, duration: 200, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
    const p = this.add.particles(x, y, 'dot', {
      speed: { min: 30, max: 140 }, scale: { start: 0.28, end: 0 }, lifespan: 260, emitting: false,
      tint: [color, 0xffffff], blendMode: 'ADD',
    });
    p.explode(8);
    this.time.delayedCall(400, () => p.destroy());
  }

  /** Hex Apprentice spells: a light pillar erupts under the target. */
  private async pillarFx(target: Actor) {
    const key = tex(this, 'hex_apprentice_burst');
    const img = this.add.sprite(target.container.x, GROUND + 6, key, 0).setOrigin(0.5, 1).setScale(1.4).setDepth(500).setBlendMode(Phaser.BlendModes.ADD);
    const frames = key === 'hex_apprentice_burst' ? STRIPS[key].meta.frames : 1;
    if (frames > 1 && !this.anims.exists('hex_burst')) {
      this.anims.create({ key: 'hex_burst', frames: this.anims.generateFrameNumbers(key, { start: 0, end: frames - 1 }), frameRate: 14, repeat: 0 });
    }
    if (frames > 1) {
      img.play('hex_burst');
      await new Promise<void>((res) => img.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => res()));
    }
    this.tweens.add({ targets: img, alpha: 0, duration: 220, ease: 'Sine.easeIn', onComplete: () => img.destroy() });
  }

  /** Spots for the summons on the field, in slot order. The last spot is the nearest. */
  private formationSpots(count: number) {
    if (count <= 0) return [];
    return FORMATIONS[Math.min(FORMATIONS.length, count) - 1];
  }

  /**
   * The summon diagonal flipped onto the enemy side. A lone enemy stays at x=1000.
   * Back is up and to the right. Front is down and toward the summons.
   */
  private enemySpots(count: number) {
    const axis = (470 + 1000) / 2;
    return this.formationSpots(count).map((s) => ({ ...s, x: axis * 2 - s.x }));
  }

  /** Yugi's monsters stand in front of him, clear of where he is planted. */
  private duelSpots(count: number) {
    const rows = [
      [{ x: 860, y: GROUND, scale: 1 }],
      [
        { x: 740, y: GROUND - 78, scale: 0.92 },
        { x: 940, y: GROUND, scale: 1.04 },
      ],
      [
        { x: 660, y: GROUND - 125, scale: 0.86 },
        { x: 800, y: GROUND - 62, scale: 0.97 },
        { x: 960, y: GROUND, scale: 1.06 },
      ],
    ];
    if (count <= 0) return [];
    return rows[Math.min(rows.length, count) - 1];
  }

  private monsterSpots(count: number) {
    const duel = this.engine.s.enemies.some((e) => e.duelist);
    return duel ? this.duelSpots(count) : this.enemySpots(count);
  }

  /** Art and size for an enemy. A duelist and their summons carry their own portrait. */
  private enemyLook(e: EnemyState): { art: string; name: string; keywords: number; scaleMul: number } {
    if (e.art && e.name) {
      const scale = e.unitId ? (G.content.units.get(e.unitId)?.scale ?? 1) : 1;
      return { art: e.art, name: e.name, keywords: e.keywords, scaleMul: scale };
    }
    const d = G.content.enemy(e.enemyId);
    return { art: d.art, name: d.name, keywords: d.keywords, scaleMul: d.tier === 'boss' ? 1.25 : 1 };
  }

  /** Put an enemy on screen. Clicks use the enemy's current slot, so a later summon can stand in front. */
  private placeEnemy(e: EnemyState, x: number, y: number, formationScale: number): Actor {
    const look = this.enemyLook(e);
    const facingLeft = !!e.duelist || !!e.unitId || look.art === 'white_dragon';
    const a = new Actor(this, x, look.art, facingLeft, e.health, e.maxHealth, look.scaleMul);
    a.container.y = y;
    const kws = kwList(look.keywords);
    a.info.setText(look.name + (kws.length ? `\n${kws.join(', ')}` : ''));
    a.intent = txt(this, 0, -a.height - 30, '', 18, '#ffe7a3', { fontStyle: 'bold', strokeThickness: 3 }).setOrigin(0.5);
    a.container.add(a.intent);
    a.setBodyScale(formationScale);
    if (e.duelist && a.intent) a.intent.setY(-a.height * 1.35 - 36);
    a.container.setDepth(e.duelist ? 35 : 40);
    a.sprite.setInteractive({ useHandCursor: true, pixelPerfect: false });
    a.sprite.on('pointerup', () => {
      const idx = this.engine.s.enemies.findIndex((en) => en.uid === e.uid);
      if (idx >= 0) this.onEnemyClicked(idx);
    });
    a.sprite.on('pointerover', () => {
      const attacker = this.aim === 'attack' ? this.attackQueue[0] : undefined;
      if (this.aim === 'enemy' || (attacker && this.engine.canReach(attacker, e))) a.sprite.setTint(0xffd27a);
    });
    a.sprite.on('pointerout', () => a.sprite.clearTint());
    this.enemies.set(e.uid, a);
    return a;
  }

  /** A monster Yugi just summoned. He stays planted; the monsters take the enemy diagonal. */
  private async summonEnemy(uid: number) {
    const e = this.engine.s.enemies.find((x) => x.uid === uid);
    if (!e || this.enemies.has(uid)) return;
    const pack = this.engine.s.enemies.filter((x) => x.health > 0 && !x.duelist);
    const index = Math.max(0, pack.findIndex((x) => x.uid === uid));
    const spot = this.monsterSpots(pack.length)[index] ?? { x: 900, y: GROUND, scale: 1 };
    const a = this.placeEnemy(e, spot.x, spot.y, spot.scale);
    a.container.setAlpha(0).setDepth(40 + index);
    void a.play('cast');
    const layout = this.layoutEnemies();
    await Promise.all([
      tween(this, { targets: a.container, alpha: 1, duration: 380, ease: 'Cubic.easeOut' }),
      layout,
    ]);
  }

  /** Move every living enemy onto the mirrored formation. The nearest one draws in front. */
  private layoutEnemies() {
    const living = this.engine.s.enemies.filter((e) => e.health > 0 && !e.duelist);
    const spots = this.monsterSpots(living.length);
    const moves: Promise<void>[] = [];
    living.forEach((e, i) => {
      const a = this.enemies.get(e.uid);
      const spot = spots[i];
      if (!a || !spot) return;
      a.setBodyScale(spot.scale);
      a.container.setDepth(40 + i);
      if (Math.abs(a.container.x - spot.x) < 1 && Math.abs(a.container.y - spot.y) < 1) return;
      this.tweens.killTweensOf(a.container);
      moves.push(tween(this, { targets: a.container, x: spot.x, y: spot.y, duration: 280, ease: 'Sine.easeOut' }));
    });
    return Promise.all(moves);
  }

  /** Move every summon onto the formation for how many are out. Nearer ones draw in front. */
  private layoutSummons() {
    const living = this.engine.s.units.filter((u): u is UnitState => !!u);
    const spots = this.formationSpots(living.length);
    this.slotMarks.forEach((mark, i) => {
      const spot = spots[i];
      if (!spot) { mark.setVisible(false); return; }
      mark.setVisible(true).setPosition(spot.x, spot.y + 2).setScale(spot.scale);
    });
    const moves: Promise<void>[] = [];
    living.forEach((u, i) => {
      const a = this.units.get(u.uid);
      const spot = spots[i];
      if (!a || !spot) return;
      a.setBodyScale(spot.scale);
      a.container.setDepth(40 + i);
      if (Math.abs(a.container.x - spot.x) < 1 && Math.abs(a.container.y - spot.y) < 1) return;
      this.tweens.killTweensOf(a.container);
      moves.push(tween(this, { targets: a.container, x: spot.x, y: spot.y, duration: 280, ease: 'Sine.easeOut' }));
    });
    return Promise.all(moves);
  }

  private async summon(uid: number, unitId: string, slot: number) {
    const d = G.content.unit(unitId);
    const st = this.engine.s.units[slot];
    const living = this.engine.s.units.filter((u): u is UnitState => !!u);
    const index = Math.max(0, living.findIndex((u) => u.uid === uid));
    const spot = this.formationSpots(living.length)[index] ?? FORMATIONS[0][0];
    const circle = this.add.image(spot.x, spot.y + 4, tex(this, 'dark_mage_summon_circle')).setScale(0.45 * spot.scale).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    await tween(this, { targets: circle, alpha: 0.9, duration: 320, ease: 'Sine.easeOut' });
    const a = new Actor(this, spot.x, d.art, false, st?.health ?? d.health, d.health, d.scale ?? 1);
    this.unitInfo(a, uid, d.name);
    a.info.setOrigin(0.5, 1);
    a.setBodyScale(spot.scale);
    a.container.setAlpha(0).setDepth(40 + index).y = spot.y - 28;
    a.sprite.setInteractive({ useHandCursor: true, pixelPerfect: true, alphaTolerance: 1 });
    a.sprite.on('pointerup', () => this.onUnitClicked(slot));
    a.sprite.on('pointerover', () => { if (this.aimingAlly()) a.sprite.setTint(0xffe7a3); });
    a.sprite.on('pointerout', () => {
      if (this.aimingAlly() || (this.aim === 'attack' && this.attackQueue[0]?.uid === uid)) a.sprite.setTint(0xffd27a);
      else a.sprite.clearTint();
    });
    this.units.set(uid, a);
    void a.play('summon');
    // Place everyone first. That clears position tweens, so the fade has to start after it.
    const layout = this.layoutSummons();
    await Promise.all([
      tween(this, { targets: a.container, alpha: 1, duration: 380, ease: 'Cubic.easeOut' }),
      layout,
    ]);
    this.tweens.add({ targets: circle, alpha: 0, duration: 420, ease: 'Sine.easeIn', onComplete: () => circle.destroy() });
  }

  private unitInfo(a: Actor, uid: number, name?: string) {
    const u = this.engine.s.units.find((x): x is UnitState => !!x && x.uid === uid);
    const d = u ? G.content.unit(u.unitId) : undefined;
    const kws = d ? kwList(d.keywords) : [];
    a.info.setText(`${name ?? d?.name ?? ''}  ⚔${u?.attack ?? d?.attack ?? 0}` + (kws.length ? `\n${kws.join(', ')}` : ''));
  }

  // ---------------------------------------------------------------- view refresh
  private refreshIntents() {
    for (const e of this.engine.s.enemies) {
      const a = this.enemies.get(e.uid);
      if (!a?.intent || e.health <= 0) continue;
      a.intent.setText(this.intentLabel(e));
    }
  }

  private intentLabel(e: EnemyState): string {
    if (e.duelist) return `Hand ${this.engine.opponentHand()}`;
    const it = e.intent; if (!it) return '';
    const dmg = this.engine.intentDamage(e);
    switch (it.kind) {
      case 'attack': return `⚔ ${dmg}${(it.hits ?? 1) > 1 ? ` x${it.hits}` : ''}`;
      case 'attackUnits': return `⚔ ${dmg} to all summons`;
      case 'sweep': return `⚔ ${dmg} to you and summons`;
      case 'hunt': return `⚔ ${dmg} to highest summon`;
      case 'block': return `🛡 ${it.amount}`;
      case 'buff': return `▲ +${it.amount} strength`;
      case 'charge': return '⚡ Charging';
    }
  }

  private refreshHud() {
    const s = this.engine.s;
    this.energyText.setText(`${this.dispEnergy}/${s.energyPerTurn}`);
    this.drawLabel.setText(`Draw ${s.draw.length}`);
    this.discardLabel.setText(`Discard ${s.discard.length}`);
    this.exhaustLabel.setText(`Exhausted ${s.exhausted.length}`);
    this.graveLabel.setText(`Graveyard ${s.graveyard?.length ?? 0}`);
    this.discardLabel.setInteractive({ useHandCursor: true });
    this.exhaustLabel.setInteractive({ useHandCursor: true });
    this.graveLabel.setInteractive({ useHandCursor: true });
    const y = H - 36;
    this.drawLabel.setPosition(20, y);
    // Padding sits inside the clickable labels, so their glyphs line up with Draw.
    this.discardLabel.setPosition(this.drawLabel.x + this.drawLabel.width + 16, y - 8);
    this.exhaustLabel.setPosition(this.discardLabel.x + this.discardLabel.width + 16, y - 8);
    this.graveLabel.setPosition(this.exhaustLabel.x + this.exhaustLabel.width + 16, y - 8);
    void MAX_UNITS;
  }

  /** A pile count the player can open. Draw stays a count, since its order is the deck. */
  private pileLabel(kind: PileKind) {
    const label = txt(this, 0, H - 36, '', 17, '#f6d98a', { fontStyle: 'bold', strokeThickness: 3 });
    label.setPadding(6, 8, 6, 8);
    label.setInteractive({ useHandCursor: true });
    label.on('pointerover', () => label.setColor('#fff6d0'));
    label.on('pointerout', () => label.setColor('#f6d98a'));
    label.on('pointerup', () => this.openPile(kind));
    return label;
  }

  /** Show every card in the discard, exhaust, or Graveyard pile. The newest card is first. */
  private openPile(kind: PileKind) {
    if (this.engine.choice) return;
    if (this.pileKind === kind) { this.closePile(); return; }
    this.hidePreview();
    this.cancelTarget();
    this.closePile();
    const s = this.engine.s;
    const cards: CardDef[] = kind === 'graveyard'
      ? (s.graveyard ?? []).map((id) => this.engine.graveyardCard(id)).reverse()
      : (kind === 'discard' ? s.discard : s.exhausted).map((ci) => this.engine.cardDef(ci)).reverse();
    const title = `${kind === 'discard' ? 'Discard' : kind === 'exhausted' ? 'Exhausted' : 'Graveyard'} (${cards.length})`;
    const layer = this.add.container(0, 0).setDepth(2200);
    const dim = this.add.rectangle(W / 2, H / 2, 8000, 8000, 0x04010f, 0.82).setInteractive();
    dim.on('pointerup', () => this.closePile());
    layer.add(dim);
    this.pileLayer = layer;
    this.pileKind = kind;

    if (!cards.length) {
      layer.add(heading(this, W / 2, H / 2 - 24, title, 36, '#f6f0e4').setOrigin(0.5));
      layer.add(txt(this, W / 2, H / 2 + 28, 'Nothing in this pile.', 22, '#e4dcff').setOrigin(0.5));
      layer.add(button(this, W / 2, H / 2 + 100, 'Close', () => this.closePile(), 160, 48, 0x3f3f46));
      return;
    }

    const perRow = 6;
    const sc = 0.68;
    const gapX = CARD_W * sc + 16;
    const gapY = CARD_H * sc + 18;
    const top = 108;
    const holder = this.add.container(0, 0);
    cards.forEach((def, k) => {
      const col = k % perRow;
      const row = Math.floor(k / perRow);
      const rowCount = Math.min(perRow, cards.length - row * perRow);
      const x = W / 2 + (col - (rowCount - 1) / 2) * gapX;
      const y = top + (CARD_H * sc) / 2 + row * gapY;
      const face = cardView(this, G.content, def, x, y).setScale(sc);
      holder.add(face);
      face.setInteractive({ useHandCursor: true });
      face.on('pointerover', () => {
        this.tweens.killTweensOf(face);
        this.tweens.add({ targets: face, scale: sc * 1.05, duration: 140, ease: 'Sine.easeOut' });
        this.armPilePreview(face, def);
      });
      face.on('pointerout', () => {
        this.tweens.killTweensOf(face);
        this.tweens.add({ targets: face, scale: sc, duration: 140, ease: 'Sine.easeOut' });
        this.schedulePilePreviewHide();
      });
      face.on('pointerup', () => this.showPilePreview(face, def));
    });
    layer.add(holder);
    const rows = Math.ceil(cards.length / perRow);
    const lastBottom = top + (rows - 1) * gapY + CARD_H * sc;
    this.pileMaxScroll = Math.max(0, lastBottom - (H - 28));
    this.pileCards = holder;

    const barH = 92;
    const topBar = this.add.rectangle(W / 2, barH / 2, W, barH, 0x04010f, 0.96).setInteractive();
    topBar.on('pointerup', () => this.closePile());
    layer.add(topBar);
    layer.add(heading(this, W / 2, 40, title, 32, '#f6f0e4').setOrigin(0.5));
    if (this.pileMaxScroll > 0) layer.add(txt(this, W / 2, 72, 'Scroll to see the rest', 16, '#c4b5fd').setOrigin(0.5));
    layer.add(button(this, W - 110, 44, 'Close', () => this.closePile(), 150, 44, 0x3f3f46));
  }

  private closePile(): boolean {
    if (!this.pileLayer) return false;
    this.pilePreviewShow?.remove(false);
    this.pilePreviewHide?.remove(false);
    this.pilePreviewShow = undefined;
    this.pilePreviewHide = undefined;
    this.pilePreview?.destroy();
    this.pilePreview = null;
    this.pilePreviewCard = null;
    this.pileLayer.destroy();
    this.pileLayer = null;
    this.pileCards = null;
    this.pileKind = null;
    this.pileMaxScroll = 0;
    return true;
  }

  private armPilePreview(card: Phaser.GameObjects.Container, def: CardDef) {
    this.pilePreviewHide?.remove(false);
    this.pilePreviewHide = undefined;
    if (this.pilePreview && this.pilePreviewCard === card) {
      this.pilePreviewShow?.remove(false);
      this.pilePreviewShow = undefined;
      return;
    }
    this.pilePreviewShow?.remove(false);
    this.pilePreviewShow = this.time.delayedCall(180, () => this.showPilePreview(card, def));
  }

  private showPilePreview(card: Phaser.GameObjects.Container, def: CardDef) {
    if (!card.active || !this.pileLayer) return;
    if (this.pilePreviewCard === card && this.pilePreview) return;
    this.hidePilePreview();
    const face = cardReadout(this, G.content, def, W / 2, H / 2).setAlpha(0).setScale(0.96).setDepth(2400);
    this.tweens.add({ targets: face, alpha: 1, scale: 1, duration: 140, ease: 'Sine.easeOut' });
    face.setInteractive(new Phaser.Geom.Rectangle(-PREVIEW_W / 2, -PREVIEW_H / 2, PREVIEW_W, PREVIEW_H), Phaser.Geom.Rectangle.Contains);
    face.on('pointerover', () => { this.pilePreviewHide?.remove(false); this.pilePreviewHide = undefined; });
    face.on('pointerout', () => this.schedulePilePreviewHide());
    this.pilePreview = face;
    this.pilePreviewCard = card;
  }

  private schedulePilePreviewHide() {
    this.pilePreviewShow?.remove(false);
    this.pilePreviewShow = undefined;
    if (!this.pilePreview) return;
    this.pilePreviewHide?.remove(false);
    this.pilePreviewHide = this.time.delayedCall(420, () => this.hidePilePreview());
  }

  private hidePilePreview() {
    this.pilePreviewShow?.remove(false);
    this.pilePreviewHide?.remove(false);
    this.pilePreviewShow = undefined;
    this.pilePreviewHide = undefined;
    this.pilePreview?.destroy();
    this.pilePreview = null;
    this.pilePreviewCard = null;
  }

  private banner(str: string, color = '#e9d5ff') {
    const t = heading(this, W / 2, 200, str, 48, color, { strokeThickness: 4 }).setOrigin(0.5).setAlpha(0).setDepth(950);
    this.tweens.add({ targets: t, alpha: 1, duration: 180, yoyo: true, hold: 500, onComplete: () => t.destroy() });
  }

  /**
   * Hand band between the energy orb and the End Turn button, sitting above the pile text.
   * Five cards spread across it. More than five overlap. A narrower band scrolls.
   */
  private handLayout(n: number) {
    const areaL = 214;
    const areaR = W - 216;
    const areaW = areaR - areaL;
    const gap = 16;
    const scale = Math.min(1.05, areaW / (5 * HAND_W + 4 * gap));
    const cardW = HAND_W * scale;
    const cardH = HAND_H * scale;
    const restY = (H - 46) - cardH / 2;
    let step = 0;
    if (n > 1 && n <= 5) step = n === 5 ? (areaW - cardW) / 4 : cardW + gap;
    if (n > 5) {
      const preferred = cardW * 0.56;
      const fit = (areaW - cardW) / (n - 1);
      step = Math.min(preferred, Math.max(42, fit));
    }
    const rowW = n <= 1 ? cardW : cardW + (n - 1) * step;
    const overflow = Math.max(0, rowW - areaW);
    const scroll = Phaser.Math.Clamp(this.handScroll, 0, overflow);
    const start = overflow > 0
      ? areaL + cardW / 2 - scroll
      : (areaL + areaR) / 2 - (rowW - cardW) / 2;
    return { scale, cardH, restY, step, overflow, start };
  }

  /** One card face, bound to a card instance for the life of that object. */
  private createHandCard(ci: { uid: number; cardId: string }) {
    const def = this.engine.cardDef(ci);
    const c = handCard(this, G.content, def, 0, 0, this.engine.costOf(def));
    c.setData('uid', ci.uid);
    c.setInteractive({ useHandCursor: true });
    c.on('pointerover', () => {
      const i = this.hand.indexOf(c);
      if (i < 0 || this.busy || this.targeting !== null || c.getData('entering')) return;
      this.handHover = i;
      this.placeCard(i);
      this.armPreview(i);
    });
    c.on('pointerout', () => {
      const i = this.hand.indexOf(c);
      if (this.handHover !== i) return;
      this.handHover = null;
      if (this.targeting === null) this.placeCard(i);
      if (!this.previewTouch) this.schedulePreviewHide();
    });
    c.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      const i = this.hand.indexOf(c);
      if (i < 0 || this.busy) return;
      if (pointer.wasTouch) {
        // Phones confirm twice: the tap opens the reading copy, and its Use button plays the card.
        if (this.targeting === null && !(this.previewTouch && this.previewUid === c.getData('uid'))) this.showPreview(i, true);
        return;
      }
      this.hidePreview();
      this.onCardClicked(i);
    });
    return c;
  }

  /**
   * Match the on-screen cards to the hand by instance id.
   * Cards already shown stay mounted. Only a card that just arrived is dealt in.
   */
  private layoutHand(_deal = false) {
    const state = this.engine.s.hand;
    const wanted = new Set(state.map((c) => c.uid));
    const kept = new Map<number, Phaser.GameObjects.Container>();
    for (const c of this.hand) {
      const uid = c.getData('uid') as number;
      if (wanted.has(uid)) kept.set(uid, c);
      else { this.tweens.killTweensOf(c); c.destroy(); }
    }
    const arrivals = state.filter((ci) => !kept.has(ci.uid)).length;
    const preview = this.handLayout(state.length);
    const hoveredUid = this.handHover !== null ? this.hand[this.handHover]?.getData('uid') as number | undefined : undefined;
    let arrived = 0;
    this.hand = state.map((ci, i) => {
      const existing = kept.get(ci.uid);
      if (existing) {
        const costText = existing.getData('costText') as Phaser.GameObjects.Text | undefined;
        if (costText) costText.setText(String(this.engine.costOf(this.engine.cardDef(ci))));
        return existing;
      }
      const c = this.createHandCard(ci);
      // Queue off the right edge. Draw order already appends, so the new card's slot is the far right.
      arrived += 1;
      c.setPosition(W + 36 + (arrivals - arrived) * 28, preview.restY).setScale(preview.scale).setAngle(0);
      c.setData('entering', true);
      c.setData('enterDelay', arrivals > 1 ? i * 40 : 0);
      return c;
    });
    this.handHover = hoveredUid == null ? null : this.hand.findIndex((c) => c.getData('uid') === hoveredUid);
    if (this.handHover !== null && this.handHover < 0) this.handHover = null;
    if (this.previewUid != null && !state.some((c) => c.uid === this.previewUid)) this.hidePreview();
    const layout = this.handLayout(this.hand.length);
    this.handOverflow = layout.overflow;
    this.handScroll = Phaser.Math.Clamp(this.handScroll, 0, layout.overflow);
    this.hand.forEach((_, i) => this.placeCard(i));
  }

  /**
   * The cards from a deck search, shown apart from the hand.
   * Picking one adds that card. Leaving the overlay puts the rest back and shuffles them.
   */
  private presentChoice(): Promise<void> {
    this.hidePreview();
    const choice = this.engine.choice;
    if (!choice) return Promise.resolve();
    if (choice.mode === 'replace') {
      return new Promise((resolve) => {
        this.replaceWait = resolve;
        this.aimHint('Choose a summon to replace', 'skip');
        this.markAllies(true);
      });
    }
    if (choice.mode === 'confirm') {
      return new Promise((resolve) => {
        const layer = openYesNo(this, 'Optional ability', 'Discard 2 cards to Summon 1 Blue-Eyes?', () => {
          this.engine.confirmChoice();
          layer.destroy();
          resolve();
        }, () => {
          this.engine.passChoice();
          layer.destroy();
          resolve();
        });
      });
    }
    const cards = choice.cards.map((ci) => ({ def: this.engine.choiceDef(ci), selectable: this.engine.canChoose(ci.uid) }));
    const step = choice.discardTotal && choice.discardsLeft ? choice.discardTotal - choice.discardsLeft + 1 : 0;
    const title = choice.mode === 'discard'
      ? (step ? `Discard ${step} of ${choice.discardTotal}` : 'Discard 1 Card')
      : choice.mode === 'reborn' ? 'Summon from the Graveyard'
      : (choice.picksLeft ?? 1) > 1 ? `Choose up to ${choice.picksLeft} Cards` : 'Choose 1 Card';
    return new Promise((resolve) => {
      const layer = openCardChoice(this, G.content, cards, (index) => {
        const ci = choice.cards[index];
        if (!ci || !this.engine.choose(ci.uid)) return;
        layer.destroy();
        resolve();
      }, () => {
        this.engine.passChoice();
        layer.destroy();
        resolve();
      }, title);
    });
  }

  /** Open the reading copy after a short pause, without moving the other cards. */
  private armPreview(i: number) {
    this.previewHide?.remove(false);
    this.previewHide = undefined;
    const uid = this.hand[i]?.getData('uid') as number | undefined;
    if (uid != null && this.previewUid === uid) {
      this.previewShow?.remove(false);
      this.previewShow = undefined;
      return;
    }
    this.previewShow?.remove(false);
    this.previewShow = this.time.delayedCall(180, () => this.showPreview(i));
  }

  private showPreview(i: number, touch = false) {
    const card = this.hand[i];
    if (!card?.active || this.busy || this.targeting !== null) return;
    const uid = card.getData('uid') as number;
    if (this.previewUid === uid && this.previewTouch === touch) return;
    this.hidePreview();
    const ci = this.engine.s.hand.find((h) => h.uid === uid);
    if (!ci) return;
    const def = this.engine.cardDef(ci);
    const face = cardReadout(this, G.content, def, undefined, undefined, this.engine.costOf(def)).setAlpha(0).setScale(0.96);
    this.tweens.add({ targets: face, alpha: 1, scale: 1, duration: 140, ease: 'Sine.easeOut' });
    face.setInteractive(new Phaser.Geom.Rectangle(-PREVIEW_W / 2, -PREVIEW_H / 2, PREVIEW_W, PREVIEW_H), Phaser.Geom.Rectangle.Contains);
    face.on('pointerover', () => { this.previewHide?.remove(false); this.previewHide = undefined; });
    face.on('pointerout', () => { if (!this.previewTouch) this.schedulePreviewHide(); });
    if (touch) {
      const y = PREVIEW_H / 2 + 38;
      const use = button(this, -78, y, 'Use card', () => {
        const at = this.hand.findIndex((h) => h.getData('uid') === uid);
        this.hidePreview();
        if (at >= 0) this.onCardClicked(at);
      }, 142, 52, 0xb45309);
      const cancel = button(this, 78, y, 'Cancel', () => this.hidePreview(), 142, 52, 0x3f3f46);
      face.add([use, cancel]);
    }
    this.previewLayer = face;
    this.previewUid = uid;
    this.previewTouch = touch;
  }

  /** Leave a moment to move from the hand card onto the reading copy. */
  private schedulePreviewHide() {
    this.previewShow?.remove(false);
    this.previewShow = undefined;
    if (!this.previewLayer) return;
    this.previewHide?.remove(false);
    this.previewHide = this.time.delayedCall(420, () => this.hidePreview());
  }

  private hidePreview() {
    this.previewShow?.remove(false);
    this.previewHide?.remove(false);
    this.previewShow = undefined;
    this.previewHide = undefined;
    this.previewLayer?.destroy();
    this.previewLayer = null;
    this.previewUid = null;
    this.previewTouch = false;
  }

  /** Slide one card to its upright slot. Hover only nudges that card; a separate copy is for reading. */
  private placeCard(i: number) {
    const c = this.hand[i];
    if (!c?.active) return;
    const m = this.handLayout(this.hand.length);
    const selected = this.targeting === i;
    const hover = !selected && this.handHover === i && !this.busy && !c.getData('entering');
    const why = this.engine.canPlay(i);
    const playable = !this.busy && (why === 'ok' || why === 'needsReplace');
    const glow = c.getData('glow') as Phaser.GameObjects.Graphics | undefined;
    const x = m.start + i * m.step;
    // Scale around the bottom edge: the extra height grows upward, and the card lifts a little past that.
    const grow = selected ? 0.14 : hover ? 0.04 : 0;
    const y = m.restY - (selected ? 42 : hover ? 6 : 0) - (m.cardH * grow) / 2;
    const scale = m.scale * (1 + grow);
    const dest = `${x.toFixed(1)},${y.toFixed(1)},${scale.toFixed(3)}`;
    c.setDepth(selected ? 760 : hover ? 720 : 600 + i);
    c.setAlpha(playable || this.busy ? 1 : 0.62);
    if (c.getData('entering')) {
      c.setDepth(880);
      if (c.getData('entranceStarted')) return;
      c.setData('entranceStarted', true);
      c.setData('dest', dest);
      this.tweens.add({
        targets: c, x, y, scale, angle: 0, duration: 380, delay: (c.getData('enterDelay') as number) || 0, ease: 'Sine.easeOut',
        onComplete: () => { if (c.active) { c.setData('entering', false); c.setData('entranceStarted', false); } },
      });
      if (glow) glow.setAlpha(0);
      return;
    }
    if (c.getData('dest') === dest && (this.tweens.isTweening(c) || (Math.abs(c.x - x) < 0.6 && Math.abs(c.y - y) < 0.6 && Math.abs(c.scaleX - scale) < 0.02))) {
      if (glow && !this.tweens.isTweening(glow)) glow.setAlpha(hover || selected ? 1 : 0);
      return;
    }
    c.setData('dest', dest);
    this.tweens.killTweensOf(c);
    if (glow) this.tweens.killTweensOf(glow);
    this.tweens.add({ targets: c, x, y, scale, angle: 0, duration: 200, ease: 'Sine.easeOut' });
    if (glow) this.tweens.add({ targets: glow, alpha: hover || selected ? 1 : 0, duration: 200, ease: 'Sine.easeOut' });
  }
}
