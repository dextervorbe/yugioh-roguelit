import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CharacterDescription as Description, DescPart } from '../../core/defs';
import { pickDescription, subscribeDescriptions, type DescriptionSlot } from './descriptionOverlay';
import './character-description.css';

const FONT = 16;

function partText(part: DescPart) {
  return typeof part === 'string' ? part : part.text;
}

function partBold(part: DescPart) {
  return typeof part === 'object' && !!part.bold;
}

/** The bottom panel of a character-select frame. Text stays live; the frame PNG is only the border. */
export function CharacterDescription({ description }: { description: Description }) {
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const press = useRef({ x: 0, y: 0, top: 0 });
  const [scroll, setScroll] = useState(false);

  useLayoutEffect(() => {
    const el = box.current;
    const inner = body.current;
    if (!el || !inner) return;
    let cancelled = false;
    const measure = () => {
      if (cancelled) return;
      setScroll(inner.offsetHeight > el.clientHeight + 1);
    };
    measure();
    document.fonts?.ready.then(measure);
    return () => { cancelled = true; };
  }, [description]);

  return (
    <div
      ref={box}
      className="character-description"
      style={{
        fontSize: FONT,
        overflowY: scroll ? 'auto' : 'hidden',
        justifyContent: scroll ? 'flex-start' : 'center',
        pointerEvents: scroll ? 'auto' : 'none',
        cursor: 'pointer',
      }}
      onPointerDown={(e) => {
        press.current = { x: e.clientX, y: e.clientY, top: box.current?.scrollTop ?? 0 };
      }}
      onPointerUp={(e) => {
        const dx = e.clientX - press.current.x;
        const dy = e.clientY - press.current.y;
        const scrolled = Math.abs((box.current?.scrollTop ?? 0) - press.current.top) > 2;
        if (!scrolled && dx * dx + dy * dy < 36) pickDescription();
      }}
    >
      <div ref={body} className="character-description-body">
        {description.map((paragraph, i) => (
          <p key={i}>
            {paragraph.map((part, j) => partBold(part)
              ? <strong key={j}>{partText(part)}</strong>
              : <span key={j}>{partText(part)}</span>)}
          </p>
        ))}
      </div>
    </div>
  );
}

/** Positions one CharacterDescription in each frame's text panel. */
export function CharacterDescriptionLayer() {
  const [slots, setSlots] = useState<DescriptionSlot[]>([]);
  useEffect(() => subscribeDescriptions(setSlots), []);
  return (
    <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 4 }}>
      {slots.map((slot) => (
        <div
          key={slot.id}
          style={{
            position: 'fixed',
            left: slot.rect.left,
            top: slot.rect.top,
            width: slot.rect.width,
            height: slot.rect.height,
            background: 'transparent',
            opacity: slot.alpha ?? 1,
            pointerEvents: 'none',
          }}
        >
          <CharacterDescription description={slot.description} />
        </div>
      ))}
    </div>
  );
}
