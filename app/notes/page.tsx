import React from 'react';
import type { Metadata } from 'next';
import NotesContent from './notes-content';

export const metadata: Metadata = {
  title: 'My notes',
  description: 'Your own notes on the orations, letters and sayings of Nahj al-Balaghah.',
  robots: { index: false },
};

export default function NotesPage() {
  return <NotesContent />;
}
