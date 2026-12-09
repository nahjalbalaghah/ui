'use client';
import React, { useState, useEffect } from 'react';
import { Book, Tag as TagIcon } from 'lucide-react';
import Link from 'next/link';
import { type Post } from '@/api/posts';
import { isArabicText } from '@/app/utils/text-formatting';

interface ListViewItemProps {
  item: Post;
  contentType: 'orations' | 'letters' | 'sayings';
  displayMode?: 'both' | 'english-only' | 'arabic-only';
  listingParams?: {
    page?: string;
    search?: string;
    sort?: string;
    edition?: string;
    display?: string;
  };
}

export default function ListViewItem({ item, contentType, displayMode = 'both', listingParams }: ListViewItemProps) {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };

    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const truncateText = (text: string, maxLength: number, mobileMaxLength?: number) => {
    const effectiveMaxLength = isMobile && mobileMaxLength ? mobileMaxLength : maxLength;
    if (text.length <= effectiveMaxLength) return text;
    return text.substring(0, effectiveMaxLength) + '...';
  };

  const getCardLink = () => {
    const baseUrl = `/content/details/${contentType}/${item.id}`;

    const params = new URLSearchParams();
    if (listingParams?.page) params.set('returnPage', listingParams.page);
    if (listingParams?.sort) params.set('returnSort', listingParams.sort);
    if (listingParams?.search) params.set('returnSearch', listingParams.search);
    if (listingParams?.edition) params.set('edition', listingParams.edition);
    if (listingParams?.display && listingParams.display !== 'both') params.set('display', listingParams.display);

    const queryString = params.toString();
    return queryString ? `${baseUrl}?${queryString}` : baseUrl;
  };

  // The listing shows each title once. Qutbuddin editions keep their English heading and TOC line
  // above the Arabic; every other edition (e.g. Attar, Milani) shows the Arabic title only.
  const editionTitles: string[] = (Array.isArray(item.editions) ? item.editions : item.editions ? [item.editions] : [])
    .map((e: any) => String(e?.title || '').toLowerCase());
  if (listingParams?.edition) editionTitles.push(listingParams.edition.toLowerCase());
  const isQutbuddin = editionTitles.some(title => title.startsWith('qutbuddin'));
  // The English/Arabic display choice only matters where English is shown
  const showEnglish = isQutbuddin && displayMode !== 'arabic-only';
  const showArabic = !isQutbuddin || displayMode !== 'english-only';

  const heading = item.heading && item.heading !== 'Untitled' ? item.heading : '';
  const headingIsArabic = isArabicText(heading) && !/[A-Za-z]/.test(heading);
  const arabicTitle = (item.TocArabic || (headingIsArabic ? heading : '') || item.title || '').trim();
  const englishHeading = showEnglish && !headingIsArabic ? heading : '';
  const tocEnglish = showEnglish ? (item.TocEnglish || '').replace(/\[\d+\]/g, '').replace(/\n/g, ' ').trim() : '';

  const getDisplayNumber = () => {
    if (item.sermonNumber) {
      const parts = item.sermonNumber.split('.');
      return parts.length > 1 ? parts[1] : parts[0];
    }
    return '';
  };

  return (
    <Link
      href={getCardLink()}
      id={getDisplayNumber() ? `listing-${getDisplayNumber()}` : undefined}
      className="block bg-white rounded-2xl shadow-sm border border-gray-200 hover:shadow-lg hover:border-[#43896B]/30 hover:bg-gray-50/50 transition-all duration-300 overflow-hidden group cursor-pointer"
    >
      <div className="flex gap-0">
        <div className="flex-shrink-0 relative">
          <div className="flex-shrink-0 h-full relative flex items-center justify-center">
            {getDisplayNumber() ? (
              <div className="w-14 h-full bg-gradient-to-br from-[#43896B] via-[#43896B]/90 to-[#367556] rounded-br-2xl rounded-r-none flex items-center justify-center relative overflow-hidden group-hover:scale-105 transition-transform duration-300">
                <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent opacity-50"></div>
                <span className="text-lg font-black text-white drop-shadow-sm relative z-10">
                  {getDisplayNumber()}
                </span>
                <div className="absolute -right-2 top-0 w-4 h-full bg-gradient-to-r from-[#367556] to-transparent transform skew-x-12"></div>
              </div>
            ) : (
              <div className="w-14 h-14 bg-gradient-to-br from-[#43896B] via-[#43896B]/90 to-[#367556] rounded-2xl rounded-r-none flex items-center justify-center relative overflow-hidden group-hover:scale-105 transition-transform duration-300">
                <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent opacity-50"></div>
                <Book className="w-7 h-7 text-white drop-shadow-sm relative z-10" />
                <div className="absolute -right-2 top-0 w-4 h-full bg-gradient-to-r from-[#367556] to-transparent transform skew-x-12"></div>
              </div>
            )}
          </div>
        </div>

        <div className="flex-grow min-w-0 py-6 pr-6 pl-8">
          <div className="flex flex-col lg:flex-row items-end gap-4 lg:items-start justify-between">
            <div className="flex-grow min-w-0">
              {englishHeading && (
                <h3 className="text-sm lg:text-lg font-bold text-gray-900 group-hover:text-[#43896B] transition-colors duration-300 leading-normal">
                  {truncateText(englishHeading, 150, 80)}
                </h3>
              )}
              {tocEnglish && (
                <p className="text-sm text-gray-700 mt-2 leading-relaxed">
                  {truncateText(tocEnglish, 150, 80)}
                </p>
              )}
              {showArabic && arabicTitle && (
                <p className={`font-taha text-sm lg:text-base text-gray-900 leading-tight ${englishHeading || tocEnglish ? 'mt-2' : ''}`} dir="rtl" style={{ lineHeight: '1.5' }}>
                  {truncateText(arabicTitle.replace(/[()]/g, '').replace(/\n/g, ' '), 150, 80)}
                </p>
              )}

              {item.tags && item.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {item.tags.slice(0, 3).map((tag) => (
                    <span
                      key={tag.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-gradient-to-r from-[#43896B]/10 to-[#43896B]/5 text-[#43896B] rounded-full border border-[#43896B]/20 group-hover:from-[#43896B]/20 group-hover:to-[#43896B]/10 transition-all duration-300"
                    >
                      <TagIcon className="w-3.5 h-3.5" />
                      {tag.name}
                    </span>
                  ))}
                  {item.tags.length > 3 && (
                    <span className="inline-flex items-center px-3 py-1.5 text-xs font-semibold bg-gray-100 text-gray-600 rounded-full border border-gray-200">
                      +{item.tags.length - 3}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex-shrink-0 flex items-center gap-2">
              <div className="size-10 rounded-full bg-gray-100 group-hover:bg-[#43896B] transition-all duration-300 flex items-center justify-center">
                <svg className="w-6 h-6 text-gray-400 group-hover:text-white transition-colors duration-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}
