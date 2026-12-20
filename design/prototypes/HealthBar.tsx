import type { CSSProperties } from "react";
import "./HealthBar.css";

type Props = {
  value: number;
  max: number;
  /** 1 = 148 x 24 px. Scales frame and text together. */
  scale?: number;
  /** Bar length in px at scale 1. The pointed ends keep their shape. */
  width?: number;
  /** Read out by screen readers, e.g. "Player health". */
  label?: string;
};

export function HealthBar({
  value,
  max,
  scale = 1,
  width = 148,
  label = "Health",
}: Props) {
  const current = Math.min(Math.max(value, 0), max);
  const ratio = max > 0 ? current / max : 0;
  // Keep a visible sliver at very low health: the pointed end would hide it.
  const fill = ratio > 0 ? Math.max(ratio, 0.07) : 0;

  return (
    <div
      className="hb"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={current}
      aria-valuetext={`${current} of ${max}`}
      data-low={ratio > 0 && ratio <= 0.25}
      style={
        {
          "--hb-scale": scale,
          "--hb-width": width,
          "--hb-fill": fill,
        } as CSSProperties
      }
    >
      <span className="hb__outline" />
      <span className="hb__frame" />
      <span className="hb__gap" />
      <span className="hb__well">
        <span className="hb__trail" />
        <span className="hb__fill" />
        <span className="hb__glint" />
      </span>
      <span className="hb__value">
        {current}/{max}
      </span>
    </div>
  );
}
