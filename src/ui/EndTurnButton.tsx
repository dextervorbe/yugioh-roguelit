import type { ButtonHTMLAttributes, CSSProperties } from "react";
import "./EndTurnButton.css";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** 1 = 182 x 64 px. Scales frame, icon and text together. */
  scale?: number;
};

export function EndTurnButton({
  scale = 1,
  children = "End Turn",
  className = "",
  style,
  ...props
}: Props) {
  return (
    <button
      type="button"
      className={`etb ${className}`.trim()}
      style={{ "--etb-scale": scale, ...style } as CSSProperties}
      {...props}
    >
      <span className="etb__frame" />
      <span className="etb__gap" />
      <span className="etb__rim" />
      <span className="etb__panel" />
      <span className="etb__stud etb__stud--left" />
      <span className="etb__stud etb__stud--right" />
      <svg
        className="etb__spur etb__spur--top"
        viewBox="0 0 42 22"
        aria-hidden="true"
      >
        <path d="M0 12 2 6 7 9 14 5 13 10 20 9 22 0 28 4 37 12 41 21 37 19 31 13 29 14Z" />
        <path className="etb__facet" d="M22 0 28 4 37 12 41 21 37 17 27 9Z" />
      </svg>
      <svg
        className="etb__spur etb__spur--bottom"
        viewBox="0 0 42 22"
        aria-hidden="true"
      >
        <path d="M0 12 2 6 7 9 14 5 13 10 20 9 22 0 28 4 37 12 41 21 37 19 31 13 29 14Z" />
        <path className="etb__facet" d="M22 0 28 4 37 12 41 21 37 17 27 9Z" />
      </svg>
      <svg className="etb__icon" viewBox="0 0 33 33" aria-hidden="true">
        <g transform="translate(16.5 16.5) rotate(-45)">
          <path className="etb__blade" d="M0-21 3.6-16V6H-3.6V-16Z" />
          <path className="etb__shade" d="M0-21 3.6-16V6H0Z" />
          <path
            className="etb__hilt"
            d="M-7.5 6H7.5V10H2V16.5H3V21H-3V16.5H-2V10H-7.5Z"
          />
        </g>
        <g transform="translate(16.5 16.5) rotate(45)">
          <path className="etb__blade" d="M0-21 3.6-16V6H-3.6V-16Z" />
          <path className="etb__shade" d="M0-21 3.6-16V6H0Z" />
          <path
            className="etb__hilt"
            d="M-7.5 6H7.5V10H2V16.5H3V21H-3V16.5H-2V10H-7.5Z"
          />
        </g>
      </svg>
      <span className="etb__label">{children}</span>
    </button>
  );
}
