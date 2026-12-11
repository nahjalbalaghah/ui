'use client';
import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { User, LogOut, NotebookPen, X, Loader2 } from 'lucide-react';
import { useAuth, useTurnedDownNotes, type TurnedDownNote } from './auth-provider';

const initials = (name: string | null, email: string | null) => {
  const source = (name || email || '?').trim();
  const parts = source.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (name && parts[1] ? parts[1][0] : '')).toUpperCase() || '?';
};

/** The text a turned-down note was written on, at its paragraph when there's just the one */
const textHref = (notes: TurnedDownNote[]) => {
  const { doc, paragraph } = notes[0];
  const params = new URLSearchParams();
  if (doc.edition) params.set('edition', doc.edition);
  if (notes.length === 1 && paragraph) params.set('highlightRef', paragraph);
  const qs = params.toString();
  return `/content/details/${doc.docType}/${doc.postId}${qs ? `?${qs}` : ''}`;
};

/**
 * Under the account button: notes the server turned down after the reader left their text (see
 * auth-provider.tsx), with links back to the texts, where the notes are waiting in their boxes
 */
function TurnedDownNotice({ notes, onDismiss }: { notes: TurnedDownNote[]; onDismiss: () => void }) {
  const byText = new Map<string, TurnedDownNote[]>();
  for (const note of notes) byText.set(note.doc.docKey, [...(byText.get(note.doc.docKey) ?? []), note]);
  return (
    <div className="account-menu__panel" role="alert">
      <div className="account-menu__who">
        <p className="account-menu__name">{notes.length === 1 ? 'A note couldn’t be saved' : `${notes.length} notes couldn’t be saved`}</p>
        <p className="account-menu__email">
          What you wrote is kept until you close or reload this page. Open {byText.size === 1 ? 'the text' : 'each text'} to
          get it back and save it again.
        </p>
      </div>
      {Array.from(byText.values()).map(list => (
        <Link key={list[0].doc.docKey} href={textHref(list)} className="account-menu__item">
          <NotebookPen aria-hidden="true" /> {list[0].doc.docTitle}
        </Link>
      ))}
      <button type="button" className="account-menu__item" onClick={onDismiss}>
        <X aria-hidden="true" /> Dismiss
      </button>
    </div>
  );
}

/** The header's account button: "Sign in", or the reader's initials with their notes and sign-out */
export default function AccountMenu() {
  const { enabled, loading, user, openSignIn, signOut, signingOut } = useAuth();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const id = useId();
  const turnedDown = useTurnedDownNotes(user?.uid ?? null);
  // The notice stays dismissed for these notes, and shows again for the next one
  const [dismissedUpTo, setDismissedUpTo] = useState(0);
  const notice = turnedDown.filter(note => note.id > dismissedUpTo);

  // The menu belongs to a signed-in reader
  useEffect(() => {
    if (!user) setOpen(false);
  }, [user]);

  // Escape, a click elsewhere or tabbing away closes the menu
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    // Left open, it would cover the display settings or the search opened next to it
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null;
      if (next && rootRef.current && !rootRef.current.contains(next)) setOpen(false);
    };
    const root = rootRef.current;
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    root?.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
      root?.removeEventListener('focusout', onFocusOut);
    };
  }, [open]);

  if (!enabled) return null;

  const checking = !user && loading;

  // The same button whether signed in or not, so keyboard focus stays on it when the reader signs in or out
  return (
    <div ref={rootRef} className="account-menu">
      <button
        ref={buttonRef}
        type="button"
        className={user ? 'header__account-btn header__account-btn--signed-in' : 'header__account-btn'}
        onClick={signingOut ? undefined : user ? () => setOpen(o => !o) : openSignIn}
        disabled={checking}
        // Signing out can wait a few seconds for notes on their way to the server. Not disabled
        // meanwhile, so it keeps keyboard focus, which stays on it as it turns into "Sign in".
        aria-disabled={signingOut || undefined}
        aria-busy={signingOut || undefined}
        aria-label={user ? `Account: ${user.name || user.email || 'signed in'}` : checking ? 'Checking sign-in' : 'Sign in'}
        aria-expanded={user ? open : undefined}
        aria-controls={user && open ? `${id}menu` : undefined}
      >
        {user && signingOut ? (
          <Loader2 className="header__account-icon sign-in__spinner" aria-hidden="true" />
        ) : !user ? (
          <>
            <User className="header__account-icon" strokeWidth={1.5} aria-hidden="true" />
            {!checking && <span className="header__account-label">Sign in</span>}
          </>
        ) : user.photoURL ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.photoURL} alt="" className="header__account-photo" referrerPolicy="no-referrer" />
        ) : (
          <span className="header__account-initials" aria-hidden="true">{initials(user.name, user.email)}</span>
        )}
      </button>
      {/* There while the reader is signed in, so it's announced when it changes */}
      {user && <span className="sr-only" role="status">{signingOut ? 'Signing out…' : ''}</span>}

      {user && open && (
        <div id={`${id}menu`} className="account-menu__panel">
          <div className="account-menu__who">
            {user.name && <p className="account-menu__name">{user.name}</p>}
            {user.email && <p className="account-menu__email">{user.email}</p>}
          </div>
          <Link href="/notes" className="account-menu__item" onClick={() => setOpen(false)}>
            <NotebookPen aria-hidden="true" /> My notes
          </Link>
          <button
            type="button"
            className="account-menu__item"
            onClick={() => {
              // Focus stays on the account button, which turns into "Sign in"
              buttonRef.current?.focus();
              setOpen(false);
              signOut().catch(err => console.error('Error signing out:', err));
            }}
          >
            <LogOut aria-hidden="true" /> Sign out
          </button>
        </div>
      )}

      {/* In the menu's place, so it gives way to the menu */}
      {user && !open && !signingOut && notice.length > 0 && (
        <TurnedDownNotice
          notes={notice}
          onDismiss={() => {
            // The notice goes, and focus back to the account button
            buttonRef.current?.focus();
            setDismissedUpTo(Math.max(...notice.map(note => note.id)));
          }}
        />
      )}
    </div>
  );
}
