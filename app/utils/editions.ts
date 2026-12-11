// How each edition is introduced to readers (the CMS stores only titles). Facts come from the
// About page and from the texts themselves.

export const DEFAULT_EDITION = 'Qutbuddin';

export interface EditionInfo {
  /** Name as readers see it */
  name: string;
  /** A few words for the edition chooser */
  short: string;
  /** One sentence, shown when the edition is chosen */
  summary: string;
  /** Whether its texts have an English translation */
  english: boolean;
}

const INFO: Record<string, EditionInfo> = {
  qutbuddin: {
    name: 'Qutbuddin',
    short: 'Arabic & English',
    summary: 'Tahera Qutbuddin’s edition and English translation (Brill, 2024), shown here with the Arabic fully vowelled, a version made for this site.',
    english: true,
  },
  'qutbuddin (minimal)': {
    name: 'Qutbuddin (Minimal)',
    short: 'Light vowelling',
    summary: 'Tahera Qutbuddin’s edition with lighter vowelling, beside her English translation.',
    english: true,
  },
  attar: {
    name: 'ʿAṭṭār',
    short: 'Arabic only',
    summary: 'Qays al-ʿAṭṭār’s critical edition of the Arabic (2025). It numbers the texts in its own way.',
    english: false,
  },
  milani: {
    name: 'Milani',
    short: 'Being added',
    summary: 'Hashim Milani’s critical edition (2010). Only its first oration has been added so far.',
    english: false,
  },
};

export function editionInfo(title: string): EditionInfo {
  return (
    INFO[title.trim().toLowerCase()] ?? {
      name: title,
      short: 'Edition',
      summary: `The ${title} edition.`,
      english: false,
    }
  );
}
