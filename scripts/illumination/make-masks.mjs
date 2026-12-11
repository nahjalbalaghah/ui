#!/usr/bin/env node
/**
 * Draw the site's flourishes: masks of illuminated pages from the Qurʾān that Ibn al-Bawwāb copied in
 * Baghdad in 391 AH / 1000–01 CE (Chester Beatty, Dublin, Is 1431). Each page is split into inks,
 * one mask apiece, which the site tints and lays over one another (FLOURISHES in app/globals.css):
 *
 *   line       outlines and ink: whatever is darker than its close surroundings (ff. 284v, 285r,
 *              and f. 8v for the footer, whose hatched gilding is smoothed vertically first, so it
 *              doesn't read as horizontal streaks)
 *   bands      the gilded bands of the interlace: smooth and brighter than their surroundings,
 *              without the hatched gilding of the fields between them (ff. 8v, 9r)
 *   palmettes  the large dark palmettes, filled (ff. 284v, 285r)
 *   rose       the rose-red grounds (ff. 284v, 285r)
 *   lapis      the blue (all four)
 *
 * Sources (source/): the Chester Beatty's photographs, each cropped to the page's ruled frame, public
 * domain as published on Wikimedia Commons, which names f. 8v "f. 8b", and so on.
 *
 * Every mask keeps only the page's inner field (no frame or border, whose straight edges would show)
 * at the same size, so the inks of a page line up. Four levels of alpha, undithered, keep the files
 * small (sharp rounds a palette down to a power-of-two bit depth, so asking it for 8 colours gives 4
 * and dithers).
 *
 * Usage: node scripts/illumination/make-masks.mjs [out]   (writes <out>/<ink>/<folio>.png;
 * out defaults to public/illumination). It needs sharp, which comes with Next.js (npm i -D sharp if
 * it is missing). The widths and heights it prints are the ones in app/components/flourish.tsx.
 */
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(process.argv[2] ?? path.join(here, '../../public/illumination'));

const WIDTH = 600;
const INSET = 0.085; // of each side: the frame and the border inside it
const LEVELS = 4;

const PAGES = {
  f8v: ['line', 'bands', 'lapis'],
  f9r: ['bands', 'lapis'],
  f284v: ['line', 'palmettes', 'rose', 'lapis'],
  f285r: ['line', 'palmettes', 'rose', 'lapis'],
};

// The line-work's vertical smoothing, px, where it isn't 0.8
const LINE_SMOOTH = { f8v: 1.4 };

const clamp = v => Math.min(1, Math.max(0, v));

const kernel = sigma => {
  const r = Math.ceil(sigma * 3);
  const k = [];
  for (let i = -r; i <= r; i++) k.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const sum = k.reduce((a, b) => a + b);
  return k.map(v => v / sum);
};

/** A Gaussian blur along one axis */
const blur1 = (src, w, h, sigma, vertical) => {
  const k = kernel(sigma);
  const r = (k.length - 1) / 2;
  const dst = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) {
        const xx = vertical ? x : Math.min(w - 1, Math.max(0, x + i));
        const yy = vertical ? Math.min(h - 1, Math.max(0, y + i)) : y;
        acc += src[yy * w + xx] * k[i + r];
      }
      dst[y * w + x] = acc;
    }
  }
  return dst;
};

const blur = (src, w, h, sigma) => blur1(blur1(src, w, h, sigma, true), w, h, sigma, false);

/** For each pixel of a mask, its distance in px to the nearest pixel outside it (chamfer 3-4) */
function depth(on, w, h) {
  const d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = on[i] ? 1e9 : 0;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (d[i]) d[i] = Math.min(d[i], at(x - 1, y) + 3, at(x, y - 1) + 3, at(x - 1, y - 1) + 4, at(x + 1, y - 1) + 4);
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (d[i]) d[i] = Math.min(d[i], at(x + 1, y) + 3, at(x, y + 1) + 3, at(x + 1, y + 1) + 4, at(x - 1, y + 1) + 4);
    }
  }
  return d.map(v => v / 3);
}

/** Keeps only the 8-connected pieces of a mask that span at least `span` px across or down */
function keepLong(on, w, h, span) {
  const label = new Int32Array(w * h).fill(-1);
  const long = [];
  const stack = [];
  for (let s = 0; s < w * h; s++) {
    if (!on[s] || label[s] >= 0) continue;
    const id = long.length;
    let [x0, x1, y0, y1] = [w, 0, h, 0];
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop();
      const x = p % w;
      const y = (p - x) / w;
      [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx;
          if (on[q] && label[q] < 0) {
            label[q] = id;
            stack.push(q);
          }
        }
      }
    }
    long.push(Math.max(x1 - x0, y1 - y0) + 1 >= span);
  }
  return on.map((v, i) => (v && long[label[i]] ? 1 : 0));
}

const INKS = {
  // Darker than its surroundings, above a floor below which the difference is the parchment's grain
  line({ grey, w, h, folio }) {
    const page = blur(blur1(grey, w, h, LINE_SMOOTH[folio] ?? 0.8, true), w, h, 0.5);
    const surroundings = blur(page, w, h, 4.5);
    return page.map((v, i) => {
      const a = clamp(((surroundings[i] - v) / 255) * 9);
      return a < 0.25 ? 0 : (a - 0.25) / 0.75;
    });
  },

  // Smooth (little texture within 1.5px) and brighter than the page around it. Flaked gilding
  // and the arabesque's specks also pass, so anything thicker than a band, or that runs less than
  // 70px, is dropped: what is left is the interlace.
  bands({ lum, w, h }) {
    const mean = blur(lum, w, h, 1.5);
    const meanSq = blur(lum.map(v => v * v), w, h, 1.5);
    const around = blur(lum, w, h, 12);
    const smooth = blur(
      mean.map((m, i) => clamp((0.075 - Math.sqrt(Math.max(0, meanSq[i] - m * m))) / 0.04) * clamp((m - around[i] + 0.02) / 0.06)),
      w,
      h,
      1.2,
    ).map(v => clamp((v - 0.25) / 0.35));
    const on = smooth.map(a => (a > 0.15 ? 1 : 0));
    const deep = depth(on, w, h);
    const fat = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (deep[y * w + x] < 6) continue;
        const r = Math.ceil(deep[y * w + x] + 1.5);
        for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++) {
          for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) {
            if ((xx - x) ** 2 + (yy - y) ** 2 <= r * r) fat[yy * w + xx] = 1;
          }
        }
      }
    }
    const kept = keepLong(on.map((v, i) => (v && !fat[i] ? 1 : 0)), w, h, 70);
    return smooth.map((a, i) => (kept[i] ? a : 0));
  },

  // Dark, and within a broad dark shape, so the thin outlines elsewhere fall away
  palmettes({ r, g, b, w, h }) {
    const dark = r.map((_, i) => clamp((95 - (0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i])) / 40));
    const broad = blur(dark, w, h, 2.5);
    return specks(dark.map((v, i) => clamp((broad[i] - 0.55) / 0.25) * v), w, h);
  },

  // Red well ahead of green, where gold has red and green about level above its blue
  rose({ r, g, b, w, h }) {
    return specks(blur(r.map((_, i) => clamp((r[i] - g[i] - (g[i] - b[i]) - 12) / 30)), w, h, 0.7), w, h);
  },

  lapis({ r, g, b, w, h }) {
    return specks(blur(b.map((v, i) => clamp((v - Math.max(r[i], g[i]) - 4) / 30)), w, h, 0.7), w, h);
  },
};

/** Drops the specks of a colour (pieces under 6px), which read as dust */
function specks(alpha, w, h) {
  const kept = keepLong(alpha.map(a => (a > 1 / 6 ? 1 : 0)), w, h, 6);
  return alpha.map((a, i) => (kept[i] ? a : 0));
}

for (const [folio, inks] of Object.entries(PAGES)) {
  const file = path.join(here, 'source', `ibn-al-bawwab-quran-${folio}.jpg`);
  const meta = await sharp(file).metadata();
  const dx = Math.round(meta.width * INSET);
  const dy = Math.round(meta.height * INSET);
  const { data, info } = await sharp(file)
    .extract({ left: dx, top: dy, width: meta.width - 2 * dx, height: meta.height - 2 * dy })
    .resize({ width: WIDTH })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const n = w * h;
  const channel = c => Float32Array.from({ length: n }, (_, i) => data[i * 3 + c]);
  const [r, g, b] = [0, 1, 2].map(c => blur(channel(c), w, h, 0.8));
  const lum = Float32Array.from({ length: n }, (_, i) => (0.299 * data[i * 3] + 0.587 * data[i * 3 + 1] + 0.114 * data[i * 3 + 2]) / 255);
  // sharp's own greyscale for the line-work, as drawn before the other inks were added
  const grey = Float32Array.from((await sharp(file).extract({ left: dx, top: dy, width: meta.width - 2 * dx, height: meta.height - 2 * dy }).resize({ width: WIDTH }).grayscale().raw().toBuffer()));

  const sizes = [];
  for (const ink of inks) {
    const alpha = INKS[ink]({ r, g, b, lum, grey, w, h, folio });
    const rgba = Buffer.alloc(n * 4);
    for (let i = 0; i < n; i++) rgba[i * 4 + 3] = Math.round((255 * Math.round(alpha[i] * (LEVELS - 1))) / (LEVELS - 1));
    mkdirSync(path.join(out, ink), { recursive: true });
    const { size } = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
      .png({ palette: true, colours: LEVELS, dither: 0, effort: 10 })
      .toFile(path.join(out, ink, `${folio}.png`));
    sizes.push(`${ink} ${Math.round(size / 1024)} KB`);
  }
  console.log(`${folio}: ${w}×${h}; ${sizes.join(', ')}`);
}
