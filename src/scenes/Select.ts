import * as Phaser from 'phaser';
import { CharacterDescription } from '../core/defs';
import { PORTRAITS } from '../art';
import { cardArts } from '../cards';
import { G, newRun, route } from '../state';

const IDS = ['yugi', 'kiba'] as const;
const DECK_NAME: Record<string, string> = { yugi: 'Dark Magician', kiba: 'Blue-Eyes' };

/** Split-stage select for Yugi and Kaiba. Stand-in frames are not part of this screen. */
export class Select extends Phaser.Scene {
  private seed?: number;
  private index = 0;
  private readonly onKey = (e: KeyboardEvent) => this.key(e);
  private readonly onBack = () => this.scene.start('Title');
  private readonly onLock = () => this.modal(true);
  private readonly onCancel = () => this.modal(false);
  private readonly onStart = () => this.start();
  private readonly onView = () => this.cards(true);
  private readonly onCloseCards = () => this.cards(false);
  private readonly onCloseZoom = () => this.zoom(null);
  private readonly onPickCard = (e: Event) => {
    const tile = (e.target as HTMLElement).closest<HTMLElement>('.select-card');
    if (tile?.dataset.id) this.zoom(tile.dataset.id);
  };
  private readonly onTileKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const tile = (e.target as HTMLElement).closest<HTMLElement>('.select-card');
    if (!tile?.dataset.id) return;
    e.preventDefault();
    e.stopPropagation();
    this.zoom(tile.dataset.id);
  };
  private readonly onRoster = (e: Event) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    const next = Number(btn.dataset.index);
    if (!Number.isInteger(next) || next === this.index) return;
    this.index = next;
    this.render();
  };

  constructor() { super('Select'); }

  create(data: { seed?: number }) {
    this.cameras.main.setBackgroundColor('#07060f');
    this.seed = data?.seed;
    this.index = 0;
    const root = document.getElementById('select-screen');
    const roster = document.getElementById('select-roster');
    const back = document.getElementById('select-back');
    const lock = document.getElementById('select-lock');
    const cancel = document.getElementById('select-cancel');
    const start = document.getElementById('select-start');
    const view = document.getElementById('select-view');
    const closeCards = document.getElementById('select-cards-close');
    const grid = document.getElementById('select-cards-grid');
    const zoom = document.getElementById('select-zoom');
    if (!root || !roster || !back || !lock || !cancel || !start || !view || !closeCards || !grid || !zoom) return;

    roster.replaceChildren();
    IDS.forEach((id, i) => {
      const ch = G.content.character(id);
      const energy = ch.energy ?? 3;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.index = String(i);
      btn.innerHTML = `<i class="select-mark">${i + 1}</i><span><strong></strong><span></span></span>`;
      btn.querySelector('strong')!.textContent = ch.name;
      btn.querySelector('span span')!.textContent = `HP ${ch.maxHp}  ·  Energy ${energy}`;
      roster.append(btn);
    });
    for (let n = 0; n < 2; n++) {
      const slot = document.createElement('div');
      slot.className = 'select-locked';
      slot.innerHTML = '<i class="select-mark">?</i><span><strong>Locked</strong><span>Another duelist later</span></span>';
      roster.append(slot);
    }

    root.classList.add('is-open');
    this.modal(false);
    this.cards(false);
    this.render();
    view.addEventListener('click', this.onView);
    closeCards.addEventListener('click', this.onCloseCards);
    grid.addEventListener('click', this.onPickCard);
    grid.addEventListener('keydown', this.onTileKey);
    zoom.addEventListener('click', this.onCloseZoom);
    roster.addEventListener('click', this.onRoster);
    back.addEventListener('click', this.onBack);
    lock.addEventListener('click', this.onLock);
    cancel.addEventListener('click', this.onCancel);
    start.addEventListener('click', this.onStart);
    window.addEventListener('keydown', this.onKey);
    this.events.once('shutdown', () => {
      root.classList.remove('is-open');
      this.modal(false);
      this.cards(false);
      view.removeEventListener('click', this.onView);
      closeCards.removeEventListener('click', this.onCloseCards);
      grid.removeEventListener('click', this.onPickCard);
      grid.removeEventListener('keydown', this.onTileKey);
      zoom.removeEventListener('click', this.onCloseZoom);
      roster.removeEventListener('click', this.onRoster);
      back.removeEventListener('click', this.onBack);
      lock.removeEventListener('click', this.onLock);
      cancel.removeEventListener('click', this.onCancel);
      start.removeEventListener('click', this.onStart);
      window.removeEventListener('keydown', this.onKey);
    });
  }

  private character() { return G.content.character(IDS[this.index]); }

  private render() {
    const ch = this.character();
    const energy = ch.energy ?? 3;
    const deck = DECK_NAME[ch.id] ?? 'Starter';
    const portrait = document.getElementById('select-portrait') as HTMLImageElement | null;
    if (portrait) {
      portrait.src = PORTRAITS[ch.art] ?? '';
      portrait.alt = ch.name;
    }
    text('select-portrait-name', ch.name.toUpperCase());
    text('select-portrait-title', ch.title);
    text('select-name', ch.name.toUpperCase());
    text('select-title', ch.title);
    text('select-hp', `${ch.maxHp} / ${ch.maxHp}`);
    text('select-energy', `${energy}`);
    text('select-deck-name', `${deck} · ${ch.starterDeck.length} cards`);
    const pips = document.getElementById('select-pips');
    if (pips) {
      pips.replaceChildren();
      for (let i = 0; i < energy; i++) pips.append(document.createElement('i'));
    }
    const cards = document.getElementById('select-deck-cards');
    if (cards) {
      cards.replaceChildren();
      const counts = new Map<string, number>();
      for (const id of ch.starterDeck) counts.set(id, (counts.get(id) ?? 0) + 1);
      for (const [id, n] of counts) {
        const li = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = G.content.card(id).name;
        const count = document.createElement('b');
        count.textContent = `×${n}`;
        li.append(name, count);
        cards.append(li);
      }
    }
    const lore = document.getElementById('select-lore');
    if (lore) fillLore(lore, ch.description);
    document.querySelectorAll<HTMLButtonElement>('#select-roster button').forEach((btn, i) => {
      const on = i === this.index;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    text('select-modal-name', ch.name);
    text('select-modal-deck', deck);
    text('select-modal-hp', `${ch.maxHp}`);
    text('select-modal-energy', `${energy}`);
  }

  private modal(open: boolean) {
    const el = document.getElementById('select-modal');
    if (!el) return;
    el.hidden = !open;
  }

  /** Every card tied to this duelist: the starter deck first, then cards only found on the path. */
  private cards(open: boolean) {
    const el = document.getElementById('select-cards');
    if (!el) return;
    el.hidden = !open;
    this.zoom(null);
    if (!open) return;
    const ch = this.character();
    text('select-cards-title', `${ch.name}'s cards`);
    const grid = document.getElementById('select-cards-grid');
    if (!grid) return;
    grid.replaceChildren();
    const starter = new Map<string, number>();
    for (const id of ch.starterDeck) starter.set(id, (starter.get(id) ?? 0) + 1);
    const ids = [...starter.keys(), ...(ch.rewardCards ?? []).filter((id) => !starter.has(id))];
    for (const id of ids) {
      const def = G.content.card(id);
      const tile = document.createElement('article');
      tile.className = 'select-card';
      tile.dataset.id = id;
      tile.tabIndex = 0;
      tile.setAttribute('role', 'button');
      tile.setAttribute('aria-label', `View ${def.name}`);
      const art = document.createElement('div');
      art.className = 'select-card-art';
      const url = cardArts[`./assets/cards/${id}.jpg`];
      if (url) art.style.backgroundImage = `url("${url}")`;
      const cost = document.createElement('span');
      cost.className = 'select-card-cost';
      cost.textContent = String(def.cost);
      const tag = document.createElement('span');
      tag.className = 'select-card-tag';
      tag.textContent = this.cardTag(id);
      art.append(cost, tag);
      const body = document.createElement('div');
      body.className = 'select-card-body';
      const name = document.createElement('strong');
      name.textContent = def.name;
      const type = document.createElement('span');
      type.className = 'select-card-type';
      type.textContent = typeLabel(def.type);
      const desc = document.createElement('p');
      desc.textContent = def.text;
      body.append(name, type, desc);
      tile.append(art, body);
      grid.append(tile);
    }
  }

  private cardTag(id: string): string {
    const n = this.character().starterDeck.filter((c) => c === id).length;
    return n ? `Starter ×${n}` : 'Found in run';
  }

  /** The full card, large. Pass null to close it. */
  private zoom(id: string | null) {
    const el = document.getElementById('select-zoom');
    if (!el) return;
    el.hidden = !id;
    if (!id) return;
    const def = G.content.card(id);
    const art = document.getElementById('select-zoom-art');
    const url = cardArts[`./assets/cards/${id}.jpg`];
    if (art) art.style.backgroundImage = url ? `url("${url}")` : '';
    text('select-zoom-cost', String(def.cost));
    text('select-zoom-name', def.name);
    text('select-zoom-type', typeLabel(def.type));
    text('select-zoom-tag', this.cardTag(id));
    text('select-zoom-text', def.text);
  }

  private start() {
    newRun(this.seed, this.character().id);
    route(this);
  }

  private key(e: KeyboardEvent) {
    if (document.getElementById('select-zoom')?.hidden === false) {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.zoom(null); }
      return;
    }
    if (document.getElementById('select-cards')?.hidden === false) {
      if (e.key === 'Escape') this.cards(false);
      return;
    }
    const open = document.getElementById('select-modal')?.hidden === false;
    if (e.key === 'Escape') {
      if (open) this.modal(false);
      else this.onBack();
      return;
    }
    if (e.key === 'Enter') {
      if (e.target instanceof HTMLButtonElement) return;
      if (open) this.start();
      else this.modal(true);
      return;
    }
    if (open) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      this.index = (this.index + dir + IDS.length) % IDS.length;
      this.render();
    }
  }
}

function typeLabel(type: string): string {
  return type === 'mage' ? 'Mage' : type === 'summon' ? 'Monster' : type === 'trap' ? 'Trap' : type === 'power' ? 'Power' : 'Spell';
}

function text(id: string, value: string) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function fillLore(el: HTMLElement, description: CharacterDescription) {
  el.replaceChildren();
  for (const para of description) {
    const p = document.createElement('p');
    for (const part of para) {
      if (typeof part === 'string') p.append(part);
      else {
        const node = document.createElement(part.bold ? 'strong' : 'span');
        node.textContent = part.text;
        p.append(node);
      }
    }
    el.append(p);
  }
}
