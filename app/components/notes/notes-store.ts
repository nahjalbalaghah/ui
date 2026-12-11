// A reader's notes, in Firestore at users/{uid}/notes/{noteId}. firestore.rules lets each signed-in
// reader read and write only their own notes, and checks every note's shape.

import type { Firestore, QuerySnapshot } from 'firebase/firestore';
import { confirmNotesSent, getFirebaseDb, markNotesWaiting } from '@/lib/firebase';
import { isSeparatelyNumbered } from '@/api/manuscripts';

export type NoteDocType = 'orations' | 'letters' | 'sayings';

/** The text a note belongs to */
export interface NoteDoc {
  /** Which text, independent of edition where the editions share numbering */
  docKey: string;
  docType: NoteDocType;
  /** "1.12", in Qutbuddin's numbering where the edition shares it */
  docNumber: string;
  /** "Oration 12 · heading", for the list of all notes */
  docTitle: string;
  /** The post the note was written on, to link back */
  postId: number;
  edition: string;
}

export interface Note extends NoteDoc {
  id: string;
  /** "1.12.3" when pinned to a paragraph; null for the whole text */
  paragraph: string | null;
  body: string;
  createdAt: Date | null;
  updatedAt: Date | null;
  /** Saved on this device and waiting to reach the server, which can't be reached (offline) */
  pending: boolean;
}

export const MAX_NOTE_LENGTH = 10000;

/**
 * Notes on a text show in every edition that shares its numbering (Qutbuddin and Qutbuddin
 * (Minimal)); an edition numbered on its own (ʿAṭṭār) keeps its notes to itself.
 */
export function noteDocKey(type: NoteDocType, number: string, edition: string) {
  const base = `${type}|${number}`;
  return isSeparatelyNumbered(edition) ? `${edition.trim().toLowerCase()}|${base}` : base;
}

/**
 * A paragraph number moved from one text number to another: renumber('4.1.3', '4.1', '1.1') is
 * '1.1.3'. Notes keep the shared numbering, so a note on ¶ 4.1.3 of Milani's Oration 1 (which
 * Milani numbers 4.1) is kept as ¶ 1.1.3 and shows beside the same paragraph in every edition.
 */
export function renumber(paragraph: string, from: string, to: string) {
  return from !== to && paragraph.startsWith(`${from}.`) ? to + paragraph.slice(from.length) : paragraph;
}

const toDate = (value: any): Date | null => (value && typeof value.toDate === 'function' ? value.toDate() : null);

function toNote(id: string, data: any, pending: boolean): Note {
  return {
    id,
    docKey: data.docKey,
    docType: data.docType,
    docNumber: data.docNumber,
    docTitle: data.docTitle,
    postId: data.postId,
    edition: data.edition,
    paragraph: data.paragraph ?? null,
    body: data.body ?? '',
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
    pending,
  };
}

// The lists below also hear when a note reaches the server, so "not synced yet" clears itself. A note
// counts as waiting only while the list is working from this device's copy (the server can't be
// reached): online, every save waits a moment for the server too, which isn't worth a word.
const isWaiting = (snapshot: { metadata: { fromCache: boolean } }, d: { metadata: { hasPendingWrites: boolean } }) =>
  d.metadata.hasPendingWrites && snapshot.metadata.fromCache;

/** How far a list of notes can be trusted */
export interface NotesStatus {
  /**
   * The server has answered, so the list has all of the reader's notes (as of the last time it could
   * be reached). Until then it has the ones kept in this browser, which may be some, all or none.
   */
  complete: boolean;
  /** Not complete, and the server can't be reached: offline, or no answer for a while */
  unreachable: boolean;
}

/** Before a list has heard from the server, or when it isn't listening */
export const NOT_ANSWERED: NotesStatus = { complete: false, unreachable: false };

/** How long the server has to answer before it counts as out of reach, as Firestore itself waits */
const SERVER_WAIT_MS = 10_000;

/**
 * Hands on each list of notes from `subscribe` with what it can be trusted for (see NotesStatus).
 * Returns a function that stops listening.
 */
function listen(
  subscribe: (next: (snapshot: QuerySnapshot) => void, error: (error: Error) => void) => () => void,
  toNotes: (snapshot: QuerySnapshot) => Note[],
  onChange: (notes: Note[], status: NotesStatus) => void,
  onError: (error: Error) => void
): () => void {
  let notes: Note[] | null = null;
  let complete = false;
  let waitedLong = false;
  const report = () => {
    if (notes) onChange(notes, { complete, unreachable: !complete && (waitedLong || navigator.onLine === false) });
  };
  // Until the server answers, going offline (or back online) or waiting long enough changes what can be said
  const recheck = () => {
    if (!complete) report();
  };
  const timer = window.setTimeout(() => {
    waitedLong = true;
    recheck();
  }, SERVER_WAIT_MS);
  window.addEventListener('online', recheck);
  window.addEventListener('offline', recheck);
  const stopChecking = () => {
    window.clearTimeout(timer);
    window.removeEventListener('online', recheck);
    window.removeEventListener('offline', recheck);
  };
  const stop = subscribe(
    snapshot => {
      if (!snapshot.metadata.fromCache) complete = true;
      notes = toNotes(snapshot);
      report();
    },
    error => {
      // The list has stopped
      stopChecking();
      onError(error);
    }
  );
  return () => {
    stop();
    stopChecking();
  };
}

/** Live notes on one text (oldest first). Returns a function that stops listening. */
export async function watchDocNotes(
  uid: string,
  docKey: string,
  onChange: (notes: Note[], status: NotesStatus) => void,
  onError: (error: Error) => void
): Promise<() => void> {
  const [db, { collection, query, where, onSnapshot }] = await Promise.all([getFirebaseDb(), import('firebase/firestore')]);
  const q = query(collection(db, 'users', uid, 'notes'), where('docKey', '==', docKey));
  return listen(
    (next, error) => onSnapshot(q, { includeMetadataChanges: true }, next, error),
    snapshot => {
      const notes = snapshot.docs.map(d => toNote(d.id, d.data({ serverTimestamps: 'estimate' }), isWaiting(snapshot, d)));
      return notes.sort((a, b) => (a.createdAt?.getTime() ?? Infinity) - (b.createdAt?.getTime() ?? Infinity));
    },
    onChange,
    onError
  );
}

/** Live notes on every text, most recently edited first */
export async function watchAllNotes(
  uid: string,
  onChange: (notes: Note[], status: NotesStatus) => void,
  onError: (error: Error) => void
): Promise<() => void> {
  const [db, { collection, query, orderBy, onSnapshot }] = await Promise.all([getFirebaseDb(), import('firebase/firestore')]);
  const q = query(collection(db, 'users', uid, 'notes'), orderBy('updatedAt', 'desc'));
  return listen(
    (next, error) => onSnapshot(q, { includeMetadataChanges: true }, next, error),
    snapshot => snapshot.docs.map(d => toNote(d.id, d.data({ serverTimestamps: 'estimate' }), isWaiting(snapshot, d))),
    onChange,
    onError
  );
}

// A write is made on this device at once (the lists show it straight away) and reaches the server
// when it can; offline, that waits for the connection. Firestore keeps waiting writes in the browser's
// storage, so they outlast the page, and until the server has them the reader is on a list that keeps
// that copy from being deleted (see lib/firebase.ts). Where the browser can't store them, Firestore
// keeps them in memory, and the page can't tell which it is: so whenever this page has writes that
// haven't reached the server, the browser asks before the page is closed or reloaded (in browsers
// that ask at all; phones mostly don't), even where they're safe in its storage.
let unsyncedWrites = 0;

function warnBeforeLeaving(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true; // older browsers
}

/** Counts a write of the reader's until the server has it (or turns it down). `db`: the Firestore it was made with. */
function track(uid: string, db: Firestore, write: Promise<unknown>): Promise<void> {
  markNotesWaiting(uid);
  if (unsyncedWrites++ === 0) window.addEventListener('beforeunload', warnBeforeLeaving);
  const settle = () => {
    if (--unsyncedWrites === 0) window.removeEventListener('beforeunload', warnBeforeLeaving);
    // Off the list once all of the reader's writes are through, this tab's and any other's
    void confirmNotesSent(uid, db);
  };
  write.then(settle, settle);
  return write.then(() => undefined);
}

/**
 * A write once it's made on this device. `synced` settles when the server has it, which offline
 * may be much later; it rejects if the server turns the write down (the change is then undone).
 */
export interface QueuedWrite {
  synced: Promise<void>;
}

export async function addNote(uid: string, doc: NoteDoc, paragraph: string | null, body: string): Promise<QueuedWrite> {
  const [db, { collection, addDoc, serverTimestamp }] = await Promise.all([getFirebaseDb(), import('firebase/firestore')]);
  const synced = track(uid, db, addDoc(collection(db, 'users', uid, 'notes'), {
    ...doc,
    paragraph,
    body: body.slice(0, MAX_NOTE_LENGTH),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  return { synced };
}

export async function updateNote(uid: string, id: string, body: string): Promise<QueuedWrite> {
  const [db, { doc, updateDoc, serverTimestamp }] = await Promise.all([getFirebaseDb(), import('firebase/firestore')]);
  const synced = track(uid, db, updateDoc(doc(db, 'users', uid, 'notes', id), { body: body.slice(0, MAX_NOTE_LENGTH), updatedAt: serverTimestamp() }));
  return { synced };
}

export async function deleteNote(uid: string, id: string): Promise<QueuedWrite> {
  const [db, { doc, deleteDoc }] = await Promise.all([getFirebaseDb(), import('firebase/firestore')]);
  const synced = track(uid, db, deleteDoc(doc(db, 'users', uid, 'notes', id)));
  return { synced };
}

/** Deletes every one of the reader's notes, for deleting their account. Needs a connection. */
export async function deleteAllNotes(uid: string) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw Object.assign(new Error('Offline'), { code: 'unavailable' });
  }
  const [db, { collection, getDocsFromServer, waitForPendingWrites, writeBatch }] = await Promise.all([getFirebaseDb(), import('firebase/firestore')]);
  // Notes written offline (on this page or an earlier one: the browser keeps them) reach the server
  // first, so they're deleted too. If they can't get there, nothing is deleted.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      waitForPendingWrites(db),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('Waiting notes didn’t reach the server'), { code: 'unavailable' })), 20_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  const snapshot = await getDocsFromServer(collection(db, 'users', uid, 'notes'));
  // A batch takes up to 500 writes
  for (let i = 0; i < snapshot.docs.length; i += 400) {
    const batch = writeBatch(db);
    snapshot.docs.slice(i, i + 400).forEach(d => batch.delete(d.ref));
    await track(uid, db, batch.commit());
  }
}
