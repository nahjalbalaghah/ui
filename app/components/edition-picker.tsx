'use client';
import React, { useId } from 'react';
import { editionInfo } from '@/app/utils/editions';

interface EditionPickerProps {
  editions: string[];
  value: string;
  onChange: (edition: string) => void;
  className?: string;
}

/**
 * Chooses the edition the site opens texts in (saved as a preference by the caller): a row of small
 * options, with a line below saying what the chosen edition is.
 */
export default function EditionPicker({ editions, value, onChange, className = '' }: EditionPickerProps) {
  const id = useId();

  if (editions.length === 0) {
    // Keeps the room the options will take, so the cards below don't jump when they load
    return <div className={`edition-chooser edition-chooser--loading ${className}`} aria-hidden="true" />;
  }

  const current = editionInfo(value);

  return (
    <div className={`edition-chooser ${className}`}>
      <div className="edition-chooser__row" role="radiogroup" aria-labelledby={`${id}label`}>
        <span id={`${id}label`} className="edition-chooser__label">Edition</span>
        {editions.map(edition => {
          const info = editionInfo(edition);
          const selected = edition === value;
          return (
            <label
              key={edition}
              className={`edition-chooser__option ${selected ? 'edition-chooser__option--active' : ''}`}
              title={info.short}
            >
              <input
                type="radio"
                className="sr-only"
                name={`${id}edition`}
                value={edition}
                checked={selected}
                onChange={() => onChange(edition)}
              />
              {info.name}
            </label>
          );
        })}
      </div>
      <p className="edition-chooser__status" aria-live="polite">
        <span className="edition-chooser__short">{current.short}</span> · {current.summary}
      </p>
    </div>
  );
}
