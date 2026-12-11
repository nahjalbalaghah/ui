'use client';
import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { NotebookPen, X, Pencil, Trash2, Loader2, ArrowRight } from 'lucide-react';
import { useAuth } from '@/app/components/auth/auth-provider';
import { Button } from '@/app/components/ui';
import { DocNotesProvider, PANEL_DRAFT, editDraft, paragraphDraft, useDocNotes } from './doc-notes';
import { MAX_NOTE_LENGTH, type Note, type NoteDoc } from './notes-store';

const formatDate = (date: Date | null) =>
  date ? date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Just now';

/**
 * A key press that belongs to an input method's composition, where Escape cancels the word being
 * composed. Safari ends the composition before it reports the Escape, but marks it with keyCode 229.
 */
const inComposition = (event: KeyboardEvent) => event.isComposing || event.keyCode === 229;

/** Phones, where the notes panel is a sheet over the lower part of the screen (as in globals.css) */
const PHONE_QUERY = '(max-width: 639px)';

/**
 * A paragraph of the text on screen: the block around its Note button, or else the block with its
 * number (not a cross-reference to it, which carries the number too)
 */
function paragraphBlock(paragraph: string) {
  const value = CSS.escape(paragraph);
  return document.querySelector(`[data-note-paragraph="${value}"]`)?.closest<HTMLElement>('[data-text-ref]')
    ?? document.querySelector<HTMLElement>(`[data-text-ref="${value}"]:not(.text-ref-marker)`);
}

/** Scrolls to a paragraph of the text on screen and flashes it */
export function goToParagraph(paragraph: string) {
  const element = paragraphBlock(paragraph);
  if (!element) return;
  // Centred below the site's header, which stays on screen; a paragraph too tall for that from its
  // start, where its number and Note button are (on phones, most are)
  const below = Math.max(document.querySelector('.header')?.getBoundingClientRect().bottom ?? 0, 0);
  const { top, height } = element.getBoundingClientRect();
  const margin = Math.max((window.innerHeight - below - height) / 2, 16);
  // A long smooth scroll is the kind of motion "reduce motion" asks to avoid
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: window.scrollY + top - below - margin, behavior: reduceMotion ? 'instant' : 'smooth' });
  element.classList.remove('note-target-flash');
  void element.offsetWidth;
  element.classList.add('note-target-flash');
}

/** Puts focus on a paragraph's Note button (when the box under the paragraph closes) */
function focusParagraphButton(paragraph: string) {
  document.querySelector<HTMLElement>(`[data-note-paragraph="${CSS.escape(paragraph)}"]`)?.focus();
}

/** A text box for a new note or an edit, saved with the button or Ctrl/Cmd+Enter */
function NoteEditor({
  draftKey,
  initial = '',
  placeholder,
  submitLabel,
  onSubmit,
  onCancel,
  autoFocus = false,
  children,
}: {
  /** Which box this is; what's typed is kept when it closes, until it's saved or cancelled */
  draftKey: string;
  initial?: string;
  placeholder: string;
  submitLabel: string;
  /** Resolves once the note is saved on this device */
  onSubmit: (body: string) => Promise<void>;
  /** Closes the box: Cancel drops what was typed, Escape keeps it for next time */
  onCancel?: () => void;
  autoFocus?: boolean;
  /** Extra controls beside the buttons (the "pin to" choice) */
  children?: React.ReactNode;
}) {
  const notes = useDocNotes();
  const draftFor = notes?.draftFor;
  const [body, setBody] = useState(() => draftFor?.(draftKey) ?? initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const serverError = notes?.saveErrors[draftKey] ?? null;
  const rejection = serverError?.seq ?? 0;
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const saveRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  // A save the server turned down: its text is back in the box (each time, as one may follow another)
  useEffect(() => {
    if (rejection) setBody(draftFor?.(draftKey) ?? '');
  }, [rejection, draftFor, draftKey]);

  const change = (text: string) => {
    setBody(text);
    notes?.setDraft(draftKey, text === initial ? null : text);
  };

  const save = async () => {
    const text = body;
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    notes?.clearSaveError(draftKey);
    try {
      // Done once the note is saved on this device; offline, it reaches the server later
      await onSubmit(text);
      notes?.setDraft(draftKey, null);
      setBody('');
      // Save disables itself while saving (and stays so with the box empty), which loses focus;
      // a box that stays open (the panel's) takes it back for the next note
      const active = document.activeElement;
      if (ref.current && (!active || active === document.body || active === saveRef.current)) ref.current.focus();
    } catch (err) {
      console.error('Error saving the note:', err);
      setError('The note couldn’t be saved. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    notes?.setDraft(draftKey, null);
    notes?.clearSaveError(draftKey);
    onCancel?.();
  };

  const shownError = error ?? serverError?.message ?? null;

  return (
    <div className="note-editor">
      <textarea
        ref={ref}
        className="note-editor__input"
        value={body}
        onChange={e => change(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
          // Closes just this box, not the notes panel around it
          if (e.key === 'Escape' && onCancel && !inComposition(e.nativeEvent)) { e.stopPropagation(); onCancel(); }
        }}
        placeholder={placeholder}
        maxLength={MAX_NOTE_LENGTH}
        rows={3}
        dir="auto"
        aria-label={placeholder}
      />
      {shownError && <p className="note-editor__error" role="alert">{shownError}</p>}
      <div className="note-editor__bar">
        {children}
        <div className="note-editor__actions">
          {onCancel && <button type="button" className="note-editor__cancel" onClick={cancel}>Cancel</button>}
          <button ref={saveRef} type="button" className="note-editor__save" onClick={save} disabled={!body.trim() || busy}>
            {busy && <Loader2 className="note-editor__spinner" aria-hidden="true" />} {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** One note: its text and date, with edit and delete (asked twice) */
function NoteCard({
  note,
  showParagraph = false,
  onDeleted,
}: {
  note: Note;
  showParagraph?: boolean;
  /** Moves focus on once the note is deleted, as the card is about to go */
  onDeleted?: () => void;
}) {
  const notes = useDocNotes();
  const draftKey = editDraft(note.id);
  const failed = !!notes?.saveErrors[draftKey];
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const editButton = useRef<HTMLButtonElement | null>(null);
  const deleteButton = useRef<HTMLButtonElement | null>(null);
  const keepButton = useRef<HTMLButtonElement | null>(null);
  // Where focus goes once the edit box or the delete question opens or closes
  const refocus = useRef<'edit' | 'delete' | 'keep' | null>(null);

  useEffect(() => {
    const buttons = { edit: editButton, delete: deleteButton, keep: keepButton };
    const target = refocus.current && buttons[refocus.current].current;
    if (!target) return;
    refocus.current = null;
    target.focus();
  }, [editing, confirming]);

  // An edit the server turned down opens again, with its text
  useEffect(() => {
    if (failed) setEditing(true);
  }, [failed]);

  if (!notes) return null;

  const closeEdit = () => {
    refocus.current = 'edit';
    setEditing(false);
  };

  const keep = () => {
    refocus.current = 'delete';
    setConfirming(false);
  };

  const edited = !!note.updatedAt && !!note.createdAt && note.updatedAt.getTime() - note.createdAt.getTime() > 60_000;

  return (
    <article className="note-card">
      {/* Only for notes on paragraphs this edition doesn't have, so it isn't a link */}
      {showParagraph && note.paragraph && <p className="note-card__para">¶ {note.paragraph}</p>}
      {editing ? (
        <NoteEditor
          draftKey={draftKey}
          initial={note.body}
          placeholder="Edit your note"
          submitLabel="Save"
          autoFocus
          onSubmit={async body => { await notes.update(note.id, body); closeEdit(); }}
          onCancel={closeEdit}
        />
      ) : (
        <p className="note-card__body" dir="auto">{note.body}</p>
      )}
      {!editing && (
        <div className="note-card__foot">
          <span className="note-card__date">
            {formatDate(note.updatedAt ?? note.createdAt)}
            {edited ? ' (edited)' : ''}
            {note.pending && (
              <>
                {' · '}
                <span className="note-card__pending" title="Saved in this browser. It reaches your account once you’re back online.">
                  Not synced yet
                </span>
              </>
            )}
          </span>
          {confirming ? (
            <span
              className="note-card__confirm"
              onKeyDown={e => {
                // Answers "Keep", and leaves the notes panel open
                if (e.key === 'Escape') { e.stopPropagation(); keep(); }
              }}
            >
              Delete this note?
              <button
                type="button"
                className="note-card__danger"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await notes.remove(note.id);
                    onDeleted?.();
                  } catch (err) {
                    console.error(err);
                    setBusy(false);
                    keep();
                  }
                }}
              >
                Delete
              </button>
              <button ref={keepButton} type="button" onClick={keep}>Keep</button>
            </span>
          ) : (
            <span className="note-card__actions">
              <button ref={editButton} type="button" onClick={() => setEditing(true)} aria-label="Edit note"><Pencil aria-hidden="true" /></button>
              <button
                ref={deleteButton}
                type="button"
                onClick={() => { refocus.current = 'keep'; setConfirming(true); }}
                aria-label="Delete note"
              >
                <Trash2 aria-hidden="true" />
              </button>
            </span>
          )}
        </div>
      )}
    </article>
  );
}

/** The reading page's "Notes" button, with how many the reader has on this text */
export function NotesButton({ className = '' }: { className?: string }) {
  const notes = useDocNotes();
  const { enabled } = useAuth();
  if (!notes || !enabled) return null;
  const count = notes.notes.length;
  // The same button as the reading page's other actions; solid while the panel is open
  return (
    <Button
      type="button"
      variant={notes.panelOpen ? 'solid' : 'outlined'}
      icon={<NotebookPen className="w-4 h-4" aria-hidden="true" />}
      className={`notes-button ${className}`}
      onClick={event => (notes.panelOpen ? notes.closePanel() : notes.openPanel(event.currentTarget))}
      aria-expanded={notes.panelOpen}
      aria-controls={notes.panelOpen ? 'notes-panel' : undefined}
    >
      Notes
      {count > 0 && <span className="notes-button__count">{count}<span className="sr-only"> {count === 1 ? 'note' : 'notes'}</span></span>}
    </Button>
  );
}

/** The panel beside the text: write a note (on the whole text or a paragraph) and see them all */
export function NotesPanel() {
  const notes = useDocNotes();
  const { enabled, user, loading: authLoading, openSignIn } = useAuth();
  const [pinTo, setPinTo] = useState<string>('');
  const panelRef = useRef<HTMLElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const id = useId();
  const open = !!notes?.panelOpen;

  // Opening the panel moves focus into it, as it comes after the whole text on the page: to the
  // note box when signed in (it takes focus itself), otherwise to the panel's heading
  useEffect(() => {
    if (open && !panelRef.current?.contains(document.activeElement)) headingRef.current?.focus();
  }, [open]);

  if (!notes || !enabled || !open) return null;

  const whole = notes.notesFor(null);
  const pinned = notes.paragraphs
    .map(paragraph => ({ paragraph, items: notes.notesFor(paragraph) }))
    .filter(group => group.items.length > 0);
  // Notes pinned to paragraphs this edition doesn't number the same way
  const elsewhere = notes.notes.filter(note => note.paragraph && !notes.paragraphs.includes(note.paragraph));
  const focusHeading = () => headingRef.current?.focus();

  // A paragraph's link goes to the paragraph, and focus goes with it to the paragraph's Note button,
  // as an in-page link would, so a keyboard or screen reader carries on from there. On phones the
  // panel is a sheet that would hide the paragraph, so it closes first.
  const jump = (paragraph: string) => {
    const block = paragraphBlock(paragraph);
    if (!block) return;
    if (window.matchMedia(PHONE_QUERY).matches) notes.closePanel();
    goToParagraph(paragraph);
    const target = block.querySelector<HTMLElement>('[data-note-paragraph]') ?? block;
    if (target === block) block.tabIndex = -1;
    // Without scrolling again: the page is on its way there
    target.focus({ preventScroll: true });
  };

  return (
    <aside
      id="notes-panel"
      ref={panelRef}
      className="notes-panel"
      aria-labelledby={`${id}title`}
      // Escape closes the panel, unless something in it (an edit, a delete question) answered it first.
      // Only while focus is in the panel: Escape in the header or a dialog is theirs.
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.defaultPrevented || inComposition(event.nativeEvent)) return;
        event.preventDefault();
        notes.closePanel();
      }}
    >
      <div className="notes-panel__head">
        <div>
          <p className="notes-panel__eyebrow">My notes</p>
          <h2 id={`${id}title`} ref={headingRef} tabIndex={-1} className="notes-panel__title">{notes.doc.docTitle}</h2>
        </div>
        <button type="button" className="notes-panel__close" onClick={notes.closePanel} aria-label="Close notes">
          <X aria-hidden="true" />
        </button>
      </div>

      {!user ? (
        authLoading ? (
          <p className="notes-panel__empty" role="status">
            <Loader2 className="note-editor__spinner" aria-hidden="true" /> Checking sign-in…
          </p>
        ) : (
          <div className="notes-panel__signed-out">
            <p>Sign in to keep your own notes on this text and on any of its paragraphs. Only you can see them.</p>
            <button type="button" className="notes-panel__sign-in" onClick={openSignIn}>Sign in</button>
          </div>
        )
      ) : (
        <>
          <NoteEditor
            draftKey={PANEL_DRAFT}
            placeholder="Write a note…"
            submitLabel="Save note"
            autoFocus
            onSubmit={body => notes.add(body, pinTo || null, PANEL_DRAFT)}
          >
            {notes.paragraphs.length > 0 && (
              <label className="note-editor__pin">
                <span>On</span>
                <select value={pinTo} onChange={e => setPinTo(e.target.value)}>
                  <option value="">the whole text</option>
                  {notes.paragraphs.map(paragraph => <option key={paragraph} value={paragraph}>¶ {paragraph}</option>)}
                </select>
              </label>
            )}
          </NoteEditor>

          <div className="notes-panel__list" aria-live="polite">
            {/* Until the server answers, an empty list may only mean the notes aren't in this browser */}
            {notes.loading || (!notes.error && !notes.notes.length && !notes.complete && !notes.unreachable) ? (
              <p className="notes-panel__empty"><Loader2 className="note-editor__spinner" aria-hidden="true" /> Loading your notes…</p>
            ) : notes.error ? (
              <p className="notes-panel__empty">{notes.error}</p>
            ) : notes.notes.length === 0 ? (
              <p className="notes-panel__empty">
                {notes.complete
                  ? 'No notes on this text yet. You can also add one beside any paragraph.'
                  : 'Your notes can’t be reached right now. They’ll appear when you’re back online.'}
              </p>
            ) : (
              <>
                {notes.unreachable && (
                  // A group of its own, for the space after it
                  <div className="notes-panel__group">
                    <p className="notes-panel__empty">Your notes can’t be reached right now, so some may be missing until you’re back online.</p>
                  </div>
                )}
                {whole.length > 0 && (
                  <section className="notes-panel__group">
                    <p className="notes-panel__group-label">The whole text</p>
                    {whole.map(note => <NoteCard key={note.id} note={note} onDeleted={focusHeading} />)}
                  </section>
                )}
                {pinned.map(group => (
                  <section key={group.paragraph} className="notes-panel__group">
                    {notes.paragraphOnScreen(group.paragraph) ? (
                      <button type="button" className="notes-panel__group-label notes-panel__group-label--link" onClick={() => jump(group.paragraph)}>
                        ¶ {group.paragraph}
                      </button>
                    ) : (
                      // Not on screen to go to (Parallel View shows the text without its Note buttons)
                      <p className="notes-panel__group-label">¶ {group.paragraph}</p>
                    )}
                    {group.items.map(note => <NoteCard key={note.id} note={note} onDeleted={focusHeading} />)}
                  </section>
                ))}
                {elsewhere.length > 0 && (
                  <section className="notes-panel__group">
                    <p className="notes-panel__group-label">Other paragraphs</p>
                    {elsewhere.map(note => <NoteCard key={note.id} note={note} showParagraph onDeleted={focusHeading} />)}
                  </section>
                )}
              </>
            )}
          </div>
        </>
      )}

      <Link href="/notes" className="notes-panel__all">All my notes <ArrowRight aria-hidden="true" /></Link>
    </aside>
  );
}

/** Beside a paragraph's number: add a note to that paragraph (shows how many it has) */
export function ParagraphNoteButton({ paragraph }: { paragraph: string }) {
  const notes = useDocNotes();
  const { enabled, user, loading, openSignIn } = useAuth();
  const noteButtonShown = notes?.noteButtonShown;
  // While it's on screen, the notes panel can go to this paragraph
  useEffect(() => (enabled ? noteButtonShown?.(paragraph) : undefined), [enabled, noteButtonShown, paragraph]);
  if (!notes || !enabled) return null;
  const count = notes.notesFor(paragraph).length;
  const composing = notes.composingFor === paragraph;
  // A returning reader's sign-in is still loading: a click now would open sign-in, then close it
  const checking = !user && loading;
  return (
    <button
      type="button"
      data-note-paragraph={paragraph}
      className={`para-note-button ${count ? 'para-note-button--has' : ''} ${composing ? 'para-note-button--active' : ''}`}
      onClick={() => (user ? notes.setComposingFor(composing ? null : paragraph) : openSignIn())}
      disabled={checking}
      aria-expanded={user ? composing : undefined}
      title={checking ? 'Checking sign-in…' : user ? `Add a note to ¶ ${paragraph}` : 'Sign in to add notes'}
    >
      <NotebookPen aria-hidden="true" />
      <span>{count ? count : 'Note'}</span>
      <span className="sr-only">{count ? ` ${count === 1 ? 'note' : 'notes'} on paragraph ${paragraph}. Add another` : ` on paragraph ${paragraph}`}</span>
    </button>
  );
}

/** Under a paragraph: the reader's notes pinned to it, and the box to add one */
export function ParagraphNotes({ paragraph }: { paragraph: string }) {
  const notes = useDocNotes();
  const { user } = useAuth();
  if (!notes || !user) return null;
  const items = notes.notesFor(paragraph);
  const composing = notes.composingFor === paragraph;
  if (!items.length && !composing) return null;
  const draftKey = paragraphDraft(paragraph);
  // Back to the paragraph's Note button as the box closes
  const close = () => {
    focusParagraphButton(paragraph);
    notes.setComposingFor(null);
  };
  return (
    <div className="para-notes">
      {items.map(note => <NoteCard key={note.id} note={note} onDeleted={() => focusParagraphButton(paragraph)} />)}
      {composing && (
        <NoteEditor
          draftKey={draftKey}
          placeholder={`A note on ¶ ${paragraph}…`}
          submitLabel="Save note"
          autoFocus
          onSubmit={async body => { await notes.add(body, paragraph, draftKey); close(); }}
          onCancel={close}
        />
      )}
    </div>
  );
}

/**
 * Scopes notes to the text on a reading page and adds the panel beside it. `textNumber` is the
 * text's number in this edition, where it differs from `doc.docNumber` (see DocNotesProvider).
 */
export function TextNotes({
  doc,
  textNumber,
  paragraphs,
  children,
}: {
  doc: NoteDoc | null;
  textNumber?: string;
  paragraphs: string[];
  children: React.ReactNode;
}) {
  if (!doc) return <>{children}</>;
  return (
    <DocNotesProvider doc={doc} textNumber={textNumber} paragraphs={paragraphs}>
      {children}
      <NotesPanel />
    </DocNotesProvider>
  );
}
