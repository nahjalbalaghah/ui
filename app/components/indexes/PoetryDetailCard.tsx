'use client';

import React from 'react';
import { parseTextReference } from '@/app/utils/text-reference';

export interface PoetryDetail {
  reference: string;
  poet: string;
  poem: string;
  translation: string;
  poemInText: string;
  source: string;
}

/** Turns a text number such as "0.4" or "1.3.2" into a readable label. */
export function getReferenceLabel(ref: string): string {
  const parsed = parseTextReference(ref);
  if (!parsed) return ref;
  const main = parsed.sectionNumber.split('.')[0];
  switch (parsed.type) {
    case 'introduction':
      return 'Radi’s Introduction';
    case 'conclusion':
      return 'Radi’s Conclusion';
    case 'oration':
      return `Oration ${main}`;
    case 'letter':
      return `Letter ${main}`;
    case 'saying':
      return `Saying ${main}`;
    default:
      return ref;
  }
}

// Strip Arabic diacritics, tatweel and whitespace, and unify Persian/Arabic letter forms,
// so a poem can be found in a passage typed with different vowelling or spacing.
const normalizeArabic = (s: string) =>
  s
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/\u06A9/g, '\u0643') // ک -> ك
    .replace(/[\u06CC\u0649]/g, '\u064A') // ی, ى -> ي
    .replace(/\s+/g, '');

const stripHtml = (s: string) =>
  s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');

const collapseWhitespace = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * Returns the part of a passage where the poem is quoted: the sentence that contains it,
 * up to and including the last line of the poem. Returns '' when the poem is not found.
 */
export function extractPoemInText(passage: string, poem: string): string {
  if (!passage || !poem) return '';
  const hemistichs = poem
    .split(/\s{2,}|\n|\r/)
    .map(normalizeArabic)
    .filter((h) => h.length > 3);
  if (hemistichs.length === 0) return '';
  const lineMatches = (line: string) => {
    const norm = normalizeArabic(line);
    return norm.length > 3 && hemistichs.some((h) => norm.includes(h) || h.includes(norm));
  };
  const sentences = stripHtml(passage).split(/(?<=[.!?؟])/);
  const excerpts: string[] = [];
  for (const sentence of sentences) {
    const lines = sentence.split(/\r?\n/);
    let last = -1;
    lines.forEach((line, i) => {
      if (lineMatches(line)) last = i;
    });
    if (last >= 0) excerpts.push(collapseWhitespace(lines.slice(0, last + 1).join(' ')));
  }
  return excerpts.join(' ');
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-[10rem_1fr] gap-1 sm:gap-6 py-4 border-b border-gray-100 last:border-b-0">
      <dt className="text-sm font-semibold uppercase tracking-wide text-gray-500">{label}</dt>
      <dd className="text-gray-900">{children}</dd>
    </div>
  );
}

const Empty = () => <span className="text-gray-400">—</span>;

export default function PoetryDetailCard({ detail }: { detail: PoetryDetail }) {
  const refs = detail.reference
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);

  return (
    <section className="bg-white rounded-2xl border border-gray-200 shadow-sm px-6 py-2 mb-8" aria-label="Poem details">
      <dl>
        <Row label="Reference">
          {refs.length > 0 ? (
            <span className="flex flex-wrap gap-x-4 gap-y-1">
              {refs.map((ref) => (
                <span key={ref}>
                  {getReferenceLabel(ref)} <span className="text-gray-400 text-sm">({ref})</span>
                </span>
              ))}
            </span>
          ) : (
            <Empty />
          )}
        </Row>
        <Row label="Poet">{detail.poet || <Empty />}</Row>
        <Row label="Full poem">
          {detail.poem ? (
            <p dir="rtl" className="text-right font-taha text-xl leading-loose whitespace-pre-wrap">
              {detail.poem}
            </p>
          ) : (
            <Empty />
          )}
        </Row>
        <Row label="Translation">
          {detail.translation ? (
            <p className="leading-relaxed whitespace-pre-wrap">{detail.translation}</p>
          ) : (
            <Empty />
          )}
        </Row>
        <Row label="Poem in text">
          {detail.poemInText ? (
            <p dir="rtl" className="text-right font-taha text-lg leading-loose">
              {detail.poemInText}
            </p>
          ) : (
            <Empty />
          )}
        </Row>
        <Row label="Source">
          {detail.source ? <p className="leading-relaxed whitespace-pre-wrap">{detail.source}</p> : <Empty />}
        </Row>
      </dl>
    </section>
  );
}
