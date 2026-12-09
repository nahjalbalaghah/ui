'use client';
import React from 'react';
import type { ManuscriptDetails } from '@/data/static-manuscripts';

interface ManuscriptDetailsContentProps {
  details: ManuscriptDetails;
}

const ManuscriptDetailsContent: React.FC<ManuscriptDetailsContentProps> = ({ details }) => (
  <div className="p-6">
    <div className="flex items-center justify-between gap-4 mb-6">
      <span className="text-sm font-medium text-gray-500">Current Library:</span>
      <span className="px-3 py-1 bg-gray-100 text-gray-800 rounded-full text-xs font-semibold">{details.name}</span>
    </div>
    <div className="space-y-4 text-sm">
      {(details.siglaEnglish || details.siglaArabic) && (
        <div>
          <span className="font-semibold text-gray-800 block mb-1">Sigla</span>
          <div className="flex gap-4">
            {details.siglaEnglish && <span>{details.siglaEnglish}</span>}
            {details.siglaArabic && <span className="font-taha" dir="rtl">{details.siglaArabic}</span>}
          </div>
        </div>
      )}
      {details.library && (<div><span className="font-semibold text-gray-800 block mb-1">Library</span><span className="text-gray-600">{details.library}</span></div>)}
      {(details.city || details.country) && (
        <div className="grid grid-cols-2 gap-4">
          {details.city && (<div><span className="font-semibold text-gray-800 block mb-1">City</span><span className="text-gray-600">{details.city}</span></div>)}
          {details.country && (<div><span className="font-semibold text-gray-800 block mb-1">Country</span><span className="text-gray-600">{details.country}</span></div>)}
        </div>
      )}
      {details.date && (<div><span className="font-semibold text-gray-800 block mb-1">Date (Hijri/Gregorian)</span><span className="text-gray-600">{details.date}</span></div>)}
      {details.catalogNumber && (<div><span className="font-semibold text-gray-800 block mb-1">Catalog no.</span><span className="text-gray-600">{details.catalogNumber}</span></div>)}
      {details.completeness && (<div><span className="font-semibold text-gray-800 block mb-1">Completeness</span><p className="text-gray-600 leading-relaxed text-xs">{details.completeness}</p></div>)}
      {details.scribe && details.scribe !== 'n/a' && (<div><span className="font-semibold text-gray-800 block mb-1">Scribe</span><span className="text-gray-600">{details.scribe}</span></div>)}
      {details.features && (<div><span className="font-semibold text-gray-800 block mb-1">Features</span><span className="text-gray-600">{details.features}</span></div>)}
      {details.permanentLink && (<div><span className="font-semibold text-gray-800 block mb-1">Permanent Link</span><a href="#" className="text-[#43896B] hover:underline">{details.permanentLink === 'create link' ? 'Link' : details.permanentLink}</a></div>)}
      {details.orationSequence && (<div><span className="font-semibold text-gray-800 block mb-1">Oration Sequence</span><span className="text-gray-600">{details.orationSequence}</span></div>)}
      {details.format && (<div><span className="font-semibold text-gray-800 block mb-1">Format</span><p className="text-gray-600 text-xs">{details.format}</p></div>)}
      {details.additionalInfo && (<div><span className="font-semibold text-gray-800 block mb-1">Additional Info</span><p className="text-gray-600 text-xs italic">{details.additionalInfo}</p></div>)}
    </div>
  </div>
);

export default ManuscriptDetailsContent;
