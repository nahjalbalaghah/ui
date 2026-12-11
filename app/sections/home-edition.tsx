'use client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { postsApi } from '@/api/posts';
import { getPreference, setPreference } from '@/app/utils/preferences';
import { DEFAULT_EDITION } from '@/app/utils/editions';

interface HomeEdition {
  /** The edition the reader has chosen (saved as their site-wide preference) */
  edition: string;
  setEdition: (edition: string) => void;
  /** Editions in the CMS, in display order (empty until loaded) */
  editions: string[];
  /** Counts the edition change, so sections can play a short "this changed" cue */
  changes: number;
  /** The editions couldn't be loaded, even after retrying */
  editionsFailed: boolean;
}

const HomeEditionContext = createContext<HomeEdition | null>(null);

/** Shares the chosen edition between the home page's sections */
export function HomeEditionProvider({ children }: { children: React.ReactNode }) {
  const [edition, setEditionState] = useState(DEFAULT_EDITION);
  const [editions, setEditions] = useState<string[]>([]);
  const [changes, setChanges] = useState(0);
  const [editionsFailed, setEditionsFailed] = useState(false);

  useEffect(() => {
    const saved = getPreference('edition');
    if (saved) setEditionState(saved);
    let cancelled = false;
    let timer: number | undefined;
    // Tried three times; after that the chooser is left out rather than staying blank
    const load = (attempt: number) => {
      postsApi.getEditions()
        .then(res => {
          if (cancelled) return;
          const titles = (res.data || []).map(e => e.title).filter(Boolean);
          if (!titles.length) throw new Error('No editions');
          setEditions(titles);
          // A saved edition the CMS no longer has (renamed or removed) gives way to the same title as
          // the CMS now writes it, or else to the default edition. The saved preference is corrected
          // too, so the other pages (search, say) don't go on using it.
          if (saved && !titles.includes(saved)) {
            const next = titles.find(title => title.toLowerCase() === saved.toLowerCase())
              ?? (titles.includes(DEFAULT_EDITION) ? DEFAULT_EDITION : titles[0]);
            setEditionState(next);
            setPreference('edition', next);
          }
        })
        .catch(err => {
          console.error('Error loading editions:', err);
          if (cancelled) return;
          if (attempt < 3) timer = window.setTimeout(() => load(attempt + 1), 3000 * attempt);
          else setEditionsFailed(true);
        });
    };
    load(1);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  // A choice made by the reader (not the saved preference loading) plays the change cue
  const setEdition = useCallback((next: string) => {
    setPreference('edition', next);
    setEditionState(next);
    setChanges(n => n + 1);
  }, []);

  const value = useMemo(
    () => ({ edition, setEdition, editions, changes, editionsFailed }),
    [edition, setEdition, editions, changes, editionsFailed]
  );
  return <HomeEditionContext.Provider value={value}>{children}</HomeEditionContext.Provider>;
}

export function useHomeEdition(): HomeEdition {
  const context = useContext(HomeEditionContext);
  if (!context) throw new Error('useHomeEdition must be used inside HomeEditionProvider');
  return context;
}
