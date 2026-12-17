import * as Phaser from 'phaser';
import { CharacterDescription } from '../core/defs';
import { PORTRAITS } from '../art';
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
    if (!root || !roster || !back || !lock || !cancel || !start) return;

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
    this.render();
    roster.addEventListener('click', this.onRoster);
    back.addEventListener('click', this.onBack);
    lock.addEventListener('click', this.onLock);
    cancel.addEventListener('click', this.onCancel);
    start.addEventListener('click', this.onStart);
    window.addEventListener('keydown', this.onKey);
    this.events.once('shutdown', () => {
      root.classList.remove('is-open');
      this.modal(false);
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

  private start() {
    newRun(this.seed, this.character().id);
    route(this);
  }

  private key(e: KeyboardEvent) {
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
