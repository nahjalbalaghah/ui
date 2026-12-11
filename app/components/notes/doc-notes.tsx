'use client';
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  keepTurnedDownNote,
  subscribeTurnedDownNotes,
  takeTurnedDownNotes,
  useAuth,
  type TurnedDownNote,
} from '@/app/components/auth/auth-provider';
import { isLoadFailure } from '@/lib/firebase';
import {
  NOT_ANSWERED,
  addNote,
  deleteNote,
  renumber,
  updateNote,
  watchDocNotes,
  type Note,
  type NoteDoc,
  type NotesStatus,
} from './notes-store';

/** Which note box a draft belongs to */
export const PANEL_DRAFT = 'panel';
export const paragraphDraft = (paragraph: string) => `para:${paragraph}`;
export const editDraft = (id: string) => `edit:${id}`;

/** A save the server turned down. `seq` changes with each one, so the box refreshes every time. */
export interface SaveError {
  message: string;
  seq: number;
}

const loadErrorMessage = (err: unknown) =>
  isLoadFailure(err) ? 'Your notes couldn’t load. Please reload the page.' : 'Your notes couldn’t be loaded.';

/**
 * The server turned a save down, perhaps long after it was made (offline). Its text is kept outside
 * this page's notes, as the reader may have moved on; the text it was written on takes it back when
 * it's open (see DocNotesProvider), and the header says so until then.
 */
function keepTurnedDown(err: unknown, note: Omit<TurnedDownNote, 'id' | 'code'>) {
  console.error('A note couldn’t be saved:', err);
  keepTurnedDownNote({ ...note, code: (err as { code?: string })?.code ?? '' });
}

interface DocNotesState {
  doc: NoteDoc;
  /** Paragraph numbers of the text as this edition shows them, in reading order, for pinning a note */
  paragraphs: string[];
  /** The reader's notes on this text, with pinned paragraphs in this edition's numbering */
  notes: Note[];
  loading: boolean;
  /**
   * The server has answered, so `notes` are all of the reader's notes on this text. Until then they're
   * the ones kept in this browser, which may be some or none of them (see NotesStatus).
   */
  complete: boolean;
  /** Not complete, and the server can't be reached (offline, or no answer for a while) */
  unreachable: boolean;
  error: string | null;
  notesFor: (paragraph: string | null) => Note[];
  /**
   * These resolve once the change is made on this device; it reaches the server when it can. If the
   * server turns it down, the text goes back into a note box (for a new note, the one named by
   * `draftKey`), with a message.
   */
  add: (body: string, paragraph: string | null, draftKey: string) => Promise<void>;
  update: (id: string, body: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Unsaved text of a note box, kept when the box closes so a draft isn't lost */
  draftFor: (key: string) => string | undefined;
  setDraft: (key: string, text: string | null) => void;
  /** Note boxes whose last save the server turned down, with what to tell the reader */
  saveErrors: Record<string, SaveError>;
  clearSaveError: (key: string) => void;
  /** The notes panel beside the text */
  panelOpen: boolean;
  /** Opens the panel; focus goes back to `opener` when it closes */
  openPanel: (opener?: HTMLElement | null) => void;
  closePanel: () => void;
  /** The paragraph whose inline note box is open, if any */
  composingFor: string | null;
  setComposingFor: (paragraph: string | null) => void;
  /**
   * Whether a paragraph is on screen with its Note button, so the panel can go to it. Parallel View
   * shows the text without them, and an edition may not have the paragraph at all.
   */
  paragraphOnScreen: (paragraph: string) => boolean;
  /** Called by a paragraph's Note button as it appears; returns the function to call as it goes */
  noteButtonShown: (paragraph: string) => () => void;
}

const DocNotesContext = createContext<DocNotesState | null>(null);

/**
 * The signed-in reader's notes on one text, live from Firestore. `textNumber` is the text's number
 * in this edition when it differs from the note's (Milani numbers Oration 1 as 4.1, notes keep 1.1).
 */
export function DocNotesProvider({
  doc,
  textNumber,
  paragraphs,
  children,
}: {
  doc: NoteDoc;
  textNumber?: string;
  paragraphs: string[];
  children: React.ReactNode;
}) {
  const { user, configured, startAuth } = useAuth();
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<NotesStatus>(NOT_ANSWERED);
  const [error, setError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [composingFor, setComposingFor] = useState<string | null>(null);
  const [saveErrors, setSaveErrors] = useState<Record<string, SaveError>>({});
  // Bumped to load the notes again after a failure
  const [attempt, setAttempt] = useState(0);
  // Drafts change on every key press; kept out of state so typing doesn't redraw every paragraph
  const drafts = useRef(new Map<string, string>());
  const opener = useRef<HTMLElement | null>(null);
  // The notes and paragraphs as last shown, for saves the server answers later
  const shown = useRef({ notes: [] as Note[], paragraphs });
  // The notes as the listener last heard them for this reader and text (null until it has)
  const heard = useRef<Note[] | null>(null);
  // Saves of this text the server turned down, waiting for the notes to load to go back in a box
  const turnedDown = useRef<TurnedDownNote[]>([]);
  // Bumped as they arrive
  const [turnedDownArrivals, setTurnedDownArrivals] = useState(0);
  // Turned-down changes put back in their note's edit box, by note
  const reopened = useRef(new Map<string, TurnedDownNote>());
  // Paragraphs with a Note button on screen, each with how many (see paragraphOnScreen)
  const [onScreen, setOnScreen] = useState<ReadonlyMap<string, number>>(() => new Map());
  const uid = user?.uid ?? null;
  const keptNumber = doc.docNumber;
  const shownNumber = textNumber || keptNumber;

  // A different reader (or none) doesn't get the last one's drafts
  useEffect(() => {
    drafts.current.clear();
    reopened.current.clear();
    setSaveErrors(previous => (Object.keys(previous).length ? {} : previous));
    setComposingFor(null);
  }, [uid]);

  // Notes that couldn't load (say, offline) are tried again when the connection is back
  useEffect(() => {
    if (!error) return;
    const retry = () => setAttempt(n => n + 1);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [error]);

  useEffect(() => {
    heard.current = null;
    setNotes([]);
    setStatus(NOT_ANSWERED);
    setError(null);
    if (!uid || !configured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    let stop: (() => void) | undefined;
    let cancelled = false;
    watchDocNotes(
      uid,
      doc.docKey,
      (next, nextStatus) => {
        if (cancelled) return;
        // Pinned paragraphs in this edition's numbering, to match the text on screen
        heard.current = next.map(note => (note.paragraph ? { ...note, paragraph: renumber(note.paragraph, keptNumber, shownNumber) } : note));
        setNotes(heard.current);
        setStatus(current =>
          current.complete === nextStatus.complete && current.unreachable === nextStatus.unreachable ? current : nextStatus
        );
        setLoading(false);
      },
      err => {
        console.error('Error loading notes:', err);
        if (!cancelled) {
          setError(loadErrorMessage(err));
          setLoading(false);
        }
      }
    )
      .then(unsubscribe => {
        if (cancelled) unsubscribe();
        else stop = unsubscribe;
      })
      .catch(err => {
        console.error('Error loading notes:', err);
        if (!cancelled) {
          setError(loadErrorMessage(err));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [uid, configured, doc.docKey, keptNumber, shownNumber, attempt]);

  useEffect(() => {
    shown.current = { notes, paragraphs };
  }, [notes, paragraphs]);

  const notesFor = useCallback(
    (paragraph: string | null) => notes.filter(note => (note.paragraph ?? null) === paragraph),
    [notes]
  );

  const draftFor = useCallback((key: string) => drafts.current.get(key), []);

  const setDraft = useCallback((key: string, text: string | null) => {
    if (text) drafts.current.set(key, text);
    else drafts.current.delete(key);
  }, []);

  const clearSaveError = useCallback((key: string) => {
    setSaveErrors(previous => {
      if (!(key in previous)) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  }, []);

  /**
   * The server turned a save down (rare: say, the note was deleted on another device while it was
   * being edited offline). The change is undone, so the text goes back into a note box, which opens
   * again with a message.
   */
  const recover = useCallback((save: TurnedDownNote) => {
    const { notes: current, paragraphs: here } = shown.current;
    // Where the note is pinned, in this edition's numbering
    const paragraph = save.paragraph && renumber(save.paragraph, keptNumber, shownNumber);
    let key: string;
    let message = 'This note couldn’t be saved. Please try again.';
    if (save.noteId !== null && save.code !== 'not-found' && current.some(note => note.id === save.noteId)) {
      key = editDraft(save.noteId);
      reopened.current.set(save.noteId, save);
    } else {
      // A new note's box (under its paragraph, if this edition has it)
      key = save.box === 'paragraph' && paragraph && here.includes(paragraph) ? paragraphDraft(paragraph) : PANEL_DRAFT;
      // The note itself is gone, and its edit box with it
      if (save.noteId !== null) message = 'This note was deleted elsewhere, so the change wasn’t saved. Save it again to keep it.';
    }
    const draft = drafts.current.get(key);
    drafts.current.set(key, draft?.trim() ? `${draft}\n\n${save.body}` : save.body);
    setSaveErrors(previous => ({ ...previous, [key]: { message, seq: (previous[key]?.seq ?? 0) + 1 } }));
    if (key === PANEL_DRAFT) setPanelOpen(true);
    else if (key.startsWith('para:')) setComposingFor(key.slice('para:'.length));
    // A note on the whole text (or a paragraph this edition doesn't number) is edited in the panel; a
    // pinned one's edit box under its paragraph opens again by itself (NoteCard watches saveErrors)
    else if (!paragraph || !here.includes(paragraph)) setPanelOpen(true);
  }, [keptNumber, shownNumber]);

  // Saves of this text the server turned down, here or after the reader had moved on: taken as the
  // text opens (before the header can show them), and put back in a note box once the notes load
  useLayoutEffect(() => {
    if (!uid) return;
    const take = () => {
      const taken = takeTurnedDownNotes(uid, doc.docKey);
      if (!taken.length) return;
      turnedDown.current.push(...taken);
      setTurnedDownArrivals(n => n + 1);
    };
    take();
    const stop = subscribeTurnedDownNotes(take);
    return () => {
      stop();
      // The reader moved on before the notes loaded: kept for the next time the text is open
      turnedDown.current.splice(0).forEach(keepTurnedDownNote);
    };
  }, [uid, doc.docKey]);

  useEffect(() => {
    // Only once the notes on screen (and so in `shown`) are ones the listener heard for this reader and
    // text, and from the server if it can be reached: the copy kept in this browser may still have a
    // note that was deleted elsewhere
    if (notes !== heard.current || !(status.complete || status.unreachable) || !turnedDown.current.length) return;
    turnedDown.current.splice(0).forEach(recover);
  }, [notes, status, turnedDownArrivals, recover]);

  // A note whose turned-down change went back in its edit box, then went itself (the list can hear of
  // a note deleted elsewhere after the change comes back): the text, if still there, moves to a new
  // note's box
  useEffect(() => {
    if (notes !== heard.current || !status.complete) return;
    reopened.current.forEach((save, id) => {
      const here = save.doc.docKey === doc.docKey;
      if (here && notes.some(note => note.id === id)) return;
      reopened.current.delete(id);
      // Another text's (the edition changed to one numbered on its own)
      if (!here) return;
      const key = editDraft(id);
      const body = drafts.current.get(key);
      drafts.current.delete(key);
      clearSaveError(key);
      if (body?.trim()) recover({ ...save, body, code: 'not-found' });
    });
  }, [notes, status, doc.docKey, recover, clearSaveError]);

  const add = useCallback(async (body: string, paragraph: string | null, draftKey: string) => {
    if (!uid) throw new Error('Not signed in');
    const text = body.trim();
    // Kept in the shared numbering, so the note shows beside this paragraph in every edition
    const kept = paragraph && renumber(paragraph, shownNumber, keptNumber);
    const { synced } = await addNote(uid, doc, kept, text);
    synced.catch(err => keepTurnedDown(err, {
      uid, doc, noteId: null, box: draftKey === PANEL_DRAFT ? 'panel' : 'paragraph', paragraph: kept, body: text,
    }));
  }, [uid, doc, shownNumber, keptNumber]);

  const update = useCallback(async (id: string, body: string) => {
    if (!uid) throw new Error('Not signed in');
    const text = body.trim();
    const pinned = shown.current.notes.find(note => note.id === id)?.paragraph ?? null;
    const kept = pinned && renumber(pinned, shownNumber, keptNumber);
    const { synced } = await updateNote(uid, id, text);
    synced.catch(err => keepTurnedDown(err, {
      uid, doc, noteId: id, box: kept ? 'paragraph' : 'panel', paragraph: kept, body: text,
    }));
  }, [uid, doc, shownNumber, keptNumber]);

  const remove = useCallback(async (id: string) => {
    if (!uid) throw new Error('Not signed in');
    // Deleted here, not elsewhere: an edit of it that was turned down goes with it
    reopened.current.delete(id);
    const { synced } = await deleteNote(uid, id);
    // Turned down, the note simply comes back
    synced.catch(err => console.error('A note couldn’t be deleted:', err));
  }, [uid]);

  const openPanel = useCallback((from?: HTMLElement | null) => {
    opener.current = from ?? null;
    // Notes need sign-in: load it now if it hasn't loaded
    startAuth();
    if (error) setAttempt(n => n + 1);
    setPanelOpen(true);
  }, [startAuth, error]);

  const closePanel = useCallback(() => {
    // Back to the Notes button, before the panel (and whatever had focus in it) goes. Without
    // scrolling there: the reader keeps their place in the text.
    const target = opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>('.notes-button');
    target?.focus({ preventScroll: true });
    setPanelOpen(false);
  }, []);

  const noteButtonShown = useCallback((paragraph: string) => {
    const count = (by: number) => setOnScreen(previous => {
      const next = new Map(previous);
      const n = (next.get(paragraph) ?? 0) + by;
      if (n > 0) next.set(paragraph, n);
      else next.delete(paragraph);
      return next;
    });
    count(1);
    return () => count(-1);
  }, []);

  const paragraphOnScreen = useCallback((paragraph: string) => onScreen.has(paragraph), [onScreen]);

  const value = useMemo<DocNotesState>(() => ({
    doc, paragraphs, notes, loading, complete: status.complete, unreachable: status.unreachable, error,
    notesFor, add, update, remove,
    draftFor, setDraft, saveErrors, clearSaveError,
    panelOpen, openPanel, closePanel, composingFor, setComposingFor,
    paragraphOnScreen, noteButtonShown,
  }), [doc, paragraphs, notes, loading, status, error, notesFor, add, update, remove, draftFor, setDraft, saveErrors, clearSaveError, panelOpen, openPanel, closePanel, composingFor, paragraphOnScreen, noteButtonShown]);

  return <DocNotesContext.Provider value={value}>{children}</DocNotesContext.Provider>;
}

/** The notes of the text on screen, or null where there are none (e.g. outside a reading page) */
export function useDocNotes(): DocNotesState | null {
  return useContext(DocNotesContext);
}
