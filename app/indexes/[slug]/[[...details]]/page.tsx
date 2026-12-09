'use client';

import React from 'react';
import { useParams, notFound } from 'next/navigation';
import NamesPlacesContent from '@/app/components/indexes/NamesPlacesContent';
import IndexTermsContent from '@/app/components/indexes/IndexTermsContent';
import QuranHadithContent from '@/app/components/indexes/QuranHadithContent';
import ReligiousConceptsContent from '@/app/components/indexes/ReligiousConceptsContent';
import GlossaryContent from '@/app/components/indexes/GlossaryContent';
import SourcesIndexContent from '@/app/components/indexes/SourcesIndexContent';
import IndexDetailDispatcher from '@/app/components/indexes/index-detail-dispatcher';

const VALID_SLUGS = ['names-places', 'terms', 'quran-hadith', 'religious-concepts', 'glossary', 'sources'];

const listingComponents: Record<string, React.FC> = {
  'names-places': NamesPlacesContent,
  'terms': IndexTermsContent,
  'quran-hadith': QuranHadithContent,
  'religious-concepts': ReligiousConceptsContent,
  'glossary': GlossaryContent,
  'sources': SourcesIndexContent,
};

export default function IndexSlugPage() {
  const params = useParams();
  let slug = params.slug as string;
  let details = params.details as string[] | undefined;

  // If slug is 'details', shift to the next param if exists
  if (slug === 'details' && details && details.length > 0) {
    slug = details[0];
    details = details.slice(1);
  }

  if (!VALID_SLUGS.includes(slug)) {
    notFound();
  }

  // No details means listing page
  if (!details || details.length === 0) {
    const ListingComponent = listingComponents[slug];
    if (!ListingComponent) {
      notFound();
    }
    return <ListingComponent />;
  }

  // The sources index has no detail pages of its own; each source links to
  // the existing per-text sources pages.
  if (slug === 'sources') {
    notFound();
  }

  // Has details means detail/dispatcher page
  return <IndexDetailDispatcher />;
}
