import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import SearchContent from './search-content';

export const metadata: Metadata = {
  title: 'Search',
  description: 'Search the orations, letters and sayings of Nahj al-Balaghah in English and Arabic, and the indexes of names, places and terms.',
};

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="search-page" />}>
      <SearchContent />
    </Suspense>
  );
}
