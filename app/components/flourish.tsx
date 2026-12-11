'use client';
import React, { useEffect, useRef, useState, type CSSProperties } from 'react';

// Illuminated pages of the Qurʾān that Ibn al-Bawwāb copied in Baghdad in 391 AH / 1000–01 CE
// (Chester Beatty, Dublin, Is 1431), each split into inks by scripts/illumination/make-masks.mjs:
// the gilded bands of the interlace in ff. 8v–9r; the outlines, dark palmettes and rose grounds of
// ff. 284v–285r (and the line-work of f. 8v, which the footer keeps); the lapis of all four. The
// footer credits them. The book is bound on the right, so in an opening the right-hand page is the
// earlier folio: ff. 8v–9r near the start, ff. 284v–285r after the colophon.
type Ink = 'line' | 'bands' | 'palmettes' | 'rose' | 'lapis';

// Each page's size and the inks it is usually laid up from, fills first and the lines over them
const PAGES = {
  f8v: { size: [600, 850], inks: ['lapis', 'bands'] },
  f9r: { size: [600, 849], inks: ['lapis', 'bands'] },
  f284v: { size: [600, 895], inks: ['palmettes', 'rose', 'lapis', 'line'] },
  f285r: { size: [600, 886], inks: ['palmettes', 'rose', 'lapis', 'line'] },
} as const;

export type FlourishPage = keyof typeof PAGES;

const srcOf = (page: FlourishPage, ink: Ink) => `/illumination/${ink}/${page}.png`;

const inksOf = (page: FlourishPage, only?: readonly Ink[]): readonly Ink[] => only ?? PAGES[page].inks;

const aspectOf = (page: FlourishPage) => ({ aspectRatio: `${PAGES[page].size[0]} / ${PAGES[page].size[1]}` });

// Loads an ink the way its CSS mask does (masks are fetched in CORS mode), so the browser makes one
// request for both
const load = (src: string) =>
  new Promise<void>(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = img.onerror = () => resolve();
    img.src = src;
  });

function Page({ page, side, inks }: { page: FlourishPage; side: 'left' | 'right'; inks: readonly Ink[] }) {
  return (
    <span className={`flourish__page flourish__page--${side}`} style={aspectOf(page)}>
      {inks.map(ink => (
        <span
          key={ink}
          className={`flourish__ink flourish__ink--${ink}`}
          style={{ '--flourish-ink': `url("${srcOf(page, ink)}")` } as CSSProperties}
        />
      ))}
    </span>
  );
}

interface FlourishProps {
  /** The page that comes in from the section's left edge */
  left?: FlourishPage;
  /** The page that comes in from the section's right edge */
  right?: FlourishPage;
  /** Only these inks, in this order, in place of each page's usual ones (the footer's line-work) */
  inks?: readonly Ink[];
  /** A modifier that sets the inks' tints for the section's background, e.g. flourish--on-green */
  className?: string;
}

/**
 * Illuminated pages coming in from a section's edges, behind its content, each in its own clearing
 * of the section's pattern. They fade in once the section is well into view and every ink has loaded.
 * Purely decorative. The section must be positioned and isolated (see FLOURISHES in globals.css).
 */
export default function Flourish({ left, right, inks, className }: FlourishProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(false);
  // The list as a string, so a new array with the same inks on each render doesn't restart the effect
  const only = inks?.join(' ');

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let live = true;
    let observers: IntersectionObserver[] = [];
    const chosen = only ? (only.split(' ') as Ink[]) : undefined;
    const srcs = [left, right]
      .filter((page): page is FlourishPage => Boolean(page))
      .flatMap(page => inksOf(page, chosen).map(ink => srcOf(page, ink)));

    // Once the section's top is 30% of the way up the screen, so the fade is seen rather than
    // over before the pages, which sit in the middle of the section, come into view; or once all of
    // it is in view, for a short last section (the footer) in a window too tall for its top ever to
    // get that far. Not quite all: at the end of the page the section can end a fraction of a pixel
    // past the window. Nothing intersects while hidden (high contrast, forced colours), so nothing
    // loads then either.
    const seen = new Promise<void>(resolve => {
      if (typeof IntersectionObserver === 'undefined') return resolve();
      const done = () => {
        observers.forEach(observer => observer.disconnect());
        resolve();
      };
      observers = [
        new IntersectionObserver(entries => entries.some(entry => entry.isIntersecting) && done(), {
          rootMargin: '0px 0px -30% 0px',
        }),
        new IntersectionObserver(entries => entries.some(entry => entry.intersectionRatio >= 0.99) && done(), {
          threshold: 0.99,
        }),
      ];
      observers.forEach(observer => observer.observe(el));
    });

    seen
      .then(() => Promise.all(srcs.map(load)))
      .then(() => {
        if (live) setShown(true);
      });
    return () => {
      live = false;
      observers.forEach(observer => observer.disconnect());
    };
  }, [left, right, only]);

  return (
    <span
      ref={ref}
      className={className ? `flourish ${className}` : 'flourish'}
      data-shown={shown ? '' : undefined}
      aria-hidden="true"
    >
      {left && <span className="flourish__clearing flourish__clearing--left" style={aspectOf(left)} />}
      {right && <span className="flourish__clearing flourish__clearing--right" style={aspectOf(right)} />}
      {left && <Page page={left} side="left" inks={inksOf(left, inks)} />}
      {right && <Page page={right} side="right" inks={inksOf(right, inks)} />}
    </span>
  );
}
