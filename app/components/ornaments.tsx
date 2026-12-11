'use client';
import React, { useId } from 'react';

// Decorative motifs from Islamic geometric art and manuscript illumination, drawn as inline SVG in
// currentColor so they follow the theme (and the colour-blind / high-contrast display settings).
// All of them are decorative: hidden from assistive technology.

/** Points of a star polygon: outer radius R, inner radius r, starting at the top */
function starPoints(cx: number, cy: number, R: number, r: number, points = 8, rotation = -90) {
  const coords: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 === 0 ? R : r;
    const angle = ((rotation + (i * 180) / points) * Math.PI) / 180;
    coords.push(`${(cx + radius * Math.cos(angle)).toFixed(2)} ${(cy + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return `M${coords.join('L')}Z`;
}

/** The khatam: an eight-pointed star made of two overlapping squares */
const KHATAM_RATIO = 0.765;

/**
 * A lattice of eight-pointed stars that touch at their tips, as on tilework and carved screens.
 * Fills its (positioned) parent.
 */
export function StarLattice({ className = '', tile = 64 }: { className?: string; tile?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const c = tile / 2;
  const R = tile * 0.354; // tips of neighbouring stars meet on the diagonals
  const star = (x: number, y: number) => starPoints(x, y, R, R * KHATAM_RATIO);
  return (
    <svg className={`ornament-lattice ${className}`} aria-hidden="true" focusable="false">
      <defs>
        <pattern id={`lattice${id}`} width={tile} height={tile} patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1">
            <path d={[star(c, c), star(0, 0), star(tile, 0), star(0, tile), star(tile, tile)].join(' ')} />
            <circle cx={c} cy={c} r={R * 0.3} />
            {[[0, c], [tile, c], [c, 0], [c, tile]].map(([x, y]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r={1.4} fill="currentColor" stroke="none" />
            ))}
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#lattice${id})`} />
    </svg>
  );
}

/** A small medallion: a khatam star around a ring and an inner star, for cards and headings */
export function StarMedallion({ className = '' }: { className?: string }) {
  return (
    <svg className={`ornament-medallion ${className}`} viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor">
        <path d={starPoints(60, 60, 56, 56 * KHATAM_RATIO)} strokeWidth="1.25" />
        <path d={starPoints(60, 60, 50, 50 * KHATAM_RATIO)} strokeWidth="0.6" />
        <circle cx="60" cy="60" r="30" strokeWidth="0.8" />
        <path d={starPoints(60, 60, 26, 12, 8, -67.5)} strokeWidth="0.8" />
      </g>
      <circle cx="60" cy="60" r="3" fill="currentColor" />
    </svg>
  );
}

/** A single small eight-pointed star, for rules and labels */
export function StarGlyph({ className = '' }: { className?: string }) {
  return (
    <svg className={`ornament-star ${className}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={starPoints(12, 12, 11, 11 * KHATAM_RATIO)} fill="none" stroke="currentColor" strokeWidth="1.25" />
      <circle cx="12" cy="12" r="2.5" fill="currentColor" />
    </svg>
  );
}

/**
 * Half of a border band: a chain of eight-pointed stars between double rules, starting with half a
 * star at its inner end. Two halves, one mirrored, meet in a whole star at the centre, so the band is
 * symmetrical at any width.
 */
function StarChainHalf({ side }: { side: 'left' | 'right' }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const w = 40;
  const R = 7;
  const r = R * KHATAM_RATIO;
  return (
    <svg className={`ornament-chain ornament-chain--${side}`} focusable="false">
      <defs>
        <pattern id={`chain${id}`} width={w} height="24" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1">
            <path d={`M${R} 9H${w - R}M${R} 15H${w - R}`} />
            <path d={starPoints(0, 12, R, r)} />
            <path d={starPoints(w, 12, R, r)} />
          </g>
          <circle cx="0" cy="12" r="1.6" fill="currentColor" />
          <circle cx={w} cy="12" r="1.6" fill="currentColor" />
        </pattern>
      </defs>
      <rect width="100%" height="24" fill={`url(#chain${id})`} />
    </svg>
  );
}

/** A border band like those framing a manuscript's text block, symmetrical about its centre */
export function OrnamentBand({ className = '' }: { className?: string }) {
  return (
    <div className={`ornament-band ${className}`} aria-hidden="true">
      <StarChainHalf side="left" />
      <StarChainHalf side="right" />
    </div>
  );
}

/** The border band with a medallion in the middle, between sections */
export function OrnamentDivider({ className = '' }: { className?: string }) {
  return (
    <div className={`ornament-divider ${className}`} aria-hidden="true">
      <OrnamentBand className="ornament-divider__band" />
      <span className="ornament-divider__medallion">
        <StarMedallion />
      </span>
    </div>
  );
}
