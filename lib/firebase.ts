// Firebase (accounts and notes). The SDK is loaded on demand in the browser, so pages don't wait for
// it, and nothing loads at all until the project's keys are set (see FIREBASE_SETUP.md). Even then,
// AuthProvider loads it only for readers who sign in, use notes, or are signed in on this device.
//
// These NEXT_PUBLIC_ values are public by design: they identify the Firebase project. What protects
// the data is firestore.rules, which lets each user read and write only their own notes.
//
// To try accounts and notes locally without the real project, run the emulators
// (`firebase emulators:start --project demo-nahj`), set NEXT_PUBLIC_FIREBASE_EMULATORS=true and leave the
// NEXT_PUBLIC_FIREBASE_* keys unset (commented out in .env.local): keys that are set win over the demo- values.

import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

/** Local development only: talk to the Firebase emulators instead of a real project */
const useEmulators = process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === 'true';

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || (useEmulators ? 'demo-key' : undefined),
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || (useEmulators ? 'demo-nahj.firebaseapp.com' : undefined),
  // A "demo-" project ID keeps the emulators from ever reaching a real project
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || (useEmulators ? 'demo-nahj' : undefined),
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || (useEmulators ? 'demo-app' : undefined),
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
};

/** Whether the keys are set; without them sign-in and notes stay hidden */
export const isFirebaseConfigured = Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);

// Each part loads once and is then shared. A load that fails (say, the connection dropped) is
// forgotten, so the next call tries again instead of failing for the rest of the visit.
let appPromise: Promise<FirebaseApp> | null = null;
let authPromise: Promise<Auth> | null = null;
let dbPromise: Promise<Firestore> | null = null;
/** When the open Firestore was created; Infinity while it's being created */
let dbCreatedAt = Infinity;
/** Firestore stopping after a sign-out, and its copy of the notes being deleted; the next one waits */
let dbClosing: Promise<void> = Promise.resolve();
/** The copy of the notes being deleted (see clearNotesCopy) */
let clearingCopy: Promise<void> | null = null;

/**
 * localStorage: when a tab last began deleting Firestore's copy of the notes, which stops the
 * Firestore other tabs had open by then
 */
const NOTES_CLEARED_KEY = 'nb-notes-cleared';

/**
 * localStorage: the readers whose notes, written in this browser, may not have reached the server
 * yet, each with a mark that changes with every note they write. The notes wait in Firestore's copy,
 * so it isn't deleted while anyone is listed, whoever signs out: on a shared computer, one reader's
 * sign-out mustn't delete another's unsent notes.
 */
const NOTES_WAITING_KEY = 'nb-notes-waiting';

/**
 * The browser storage (an IndexedDB database) Firestore keeps its copy of the notes in. Firestore
 * names it after the app and the project, and its own clearIndexedDbPersistence deletes it by this
 * name; it's deleted directly here, so that needs neither Firestore's code nor a connection.
 */
const NOTES_DATABASE = `firestore/[DEFAULT]/${config.projectId}/main`;

/** The longest signing out waits for notes on their way to reach the server */
const SIGN_OUT_WAIT_MS = 3000;

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function getApp(): Promise<FirebaseApp> {
  if (!isFirebaseConfigured) return Promise.reject(new Error('Firebase is not configured'));
  appPromise ??= import('firebase/app')
    .then(({ initializeApp, getApps }) => getApps()[0] ?? initializeApp(config))
    .catch(err => {
      appPromise = null;
      throw err;
    });
  return appPromise;
}

/**
 * Firebase Auth, created on first use. `forSignIn`: it is being created for a reader who may be about
 * to sign in. On phones and Safari, Google's sign-in scripts and iframe then get ready straight away,
 * because the Google pop-up must open right from the reader's tap or the browser blocks it. Auth
 * created for a reader already signed in on this device loads none of that; the Google sign-in calls
 * pass it themselves when they run (see auth-provider.tsx).
 */
export function getFirebaseAuth({ forSignIn = false }: { forSignIn?: boolean } = {}): Promise<Auth> {
  authPromise ??= Promise.all([getApp(), import('firebase/auth')])
    .then(([app, { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, browserPopupRedirectResolver, connectAuthEmulator }]) => {
      // Stays signed in on this device, as getAuth() would
      const auth = initializeAuth(app, {
        persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
        ...(forSignIn ? { popupRedirectResolver: browserPopupRedirectResolver } : {}),
      });
      if (useEmulators) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      return auth;
    })
    .catch(err => {
      authPromise = null;
      throw err;
    });
  return authPromise;
}

/**
 * The site's own code for sign-in or notes didn't download (the connection dropped while it loaded).
 * The browser keeps that failure until the page is reloaded, so trying again without a reload can't
 * work: the reader is told to reload instead.
 */
export function isLoadFailure(error: unknown): boolean {
  const { name = '', message = '' } = (error ?? {}) as { name?: string; message?: string };
  return name === 'ChunkLoadError'
    || /Failed to load chunk|Loading chunk \S+ failed|dynamically imported module|Importing a module script failed/i.test(message);
}

/** A new Firestore. It starts (opens its storage, connects) only when first used. */
function createDb(): Promise<Firestore> {
  return Promise.all([getApp(), import('firebase/firestore')]).then(
    ([app, { initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator }]) => {
      let db: Firestore;
      try {
        // The reader's notes are kept in the browser's storage (IndexedDB), shared by the site's open
        // tabs, so they show offline, and a note saved offline outlasts a reload, a closed tab or a
        // phone putting the page away. Where the browser can't store them, Firestore keeps them in
        // memory instead (only while the page is open).
        db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
      } catch {
        // Created already: a hot reload in development runs this file again, but Firebase keeps its state
        db = getFirestore(app);
      }
      if (useEmulators) connectFirestoreEmulator(db, '127.0.0.1', 8080);
      return db;
    }
  );
}

/** Whether a tab deleted Firestore's copy of the notes after `time` */
function notesClearedSince(time: number): boolean {
  try {
    return Number(window.localStorage.getItem(NOTES_CLEARED_KEY)) > time;
  } catch {
    return false;
  }
}

export function getFirebaseDb(): Promise<Firestore> {
  // Another tab signed out and deleted the copy of the notes this tab's Firestore was using, which
  // stopped it: a new one starts
  if (dbPromise && notesClearedSince(dbCreatedAt)) void closeFirebaseDb();
  if (!dbPromise) {
    dbCreatedAt = Infinity;
    const promise: Promise<Firestore> = dbClosing
      .then(createDb)
      .then(db => {
        if (dbPromise === promise) dbCreatedAt = Date.now();
        return db;
      })
      .catch(err => {
        if (dbPromise === promise) dbPromise = null;
        throw err;
      });
    dbPromise = promise;
  }
  return dbPromise;
}

/** The readers whose notes may not have reached the server yet, with their marks (see NOTES_WAITING_KEY) */
function waitingList(): Record<string, string> {
  try {
    const list = JSON.parse(window.localStorage.getItem(NOTES_WAITING_KEY) || '{}');
    return list && typeof list === 'object' && !Array.isArray(list) ? list : {};
  } catch {
    return {};
  }
}

function saveWaitingList(list: Record<string, string>) {
  try {
    if (Object.keys(list).length) window.localStorage.setItem(NOTES_WAITING_KEY, JSON.stringify(list));
    else window.localStorage.removeItem(NOTES_WAITING_KEY);
  } catch {
    // Storage is blocked, so Firestore keeps the notes in memory, where only this page has them
  }
}

const anyNotesWaiting = () => Object.keys(waitingList()).length > 0;

/** A note of the reader's was written in this browser: their notes stay in the copy until the server has it */
export function markNotesWaiting(uid: string) {
  saveWaitingList({ ...waitingList(), [uid]: `${Date.now()}-${Math.random().toString(36).slice(2)}` });
}

/** Takes the reader off the list, whatever they wrote: their account is deleted, so nothing of theirs can go */
export function forgetNotesWaiting(uid: string) {
  const list = waitingList();
  if (!(uid in list)) return;
  delete list[uid];
  saveWaitingList(list);
}

/** Someone is signed in, as far as this page knows */
async function someoneSignedIn(): Promise<boolean> {
  const auth = authPromise && (await authPromise.catch(() => null));
  return !!auth?.currentUser;
}

/**
 * Waits until the server has every note the reader wrote in this browser (on this page, in another
 * tab, or before a reload), then takes them off the waiting list. Resolves false instead if they
 * aren't the reader signed in, or stop being first: Firestore answers only for the reader signed in,
 * and turns the question down when that changes. `db`: the Firestore the notes were written with.
 */
export async function confirmNotesSent(uid: string, db?: Firestore): Promise<boolean> {
  try {
    const [firestore, auth, { waitForPendingWrites }] = await Promise.all([
      db ?? getFirebaseDb(),
      getFirebaseAuth(),
      import('firebase/firestore'),
    ]);
    if (auth.currentUser?.uid !== uid) return false;
    // Read as the question is asked: a note written after it changes the mark, so isn't taken for sent
    const mark = waitingList()[uid];
    await waitForPendingWrites(firestore);
    const list = waitingList();
    if (mark !== undefined && list[uid] === mark) {
      delete list[uid];
      saveWaitingList(list);
    }
    return true;
  } catch {
    // Firestore didn't load, or was stopped (signing out, or another tab deleting the copy)
    return false;
  }
}

/** At sign-in: notes the reader left waiting in this browser when they last signed out go now */
export function sendWaitingNotes(uid: string) {
  if (uid in waitingList()) void confirmNotesSent(uid);
}

/** Whether the storage Firestore keeps its copy of the notes in exists; false where the browser can't say */
async function notesDatabaseExists(): Promise<boolean> {
  try {
    return (await indexedDB.databases()).some(({ name }) => name === NOTES_DATABASE);
  } catch {
    return false;
  }
}

/** Deletes the storage Firestore keeps its copy of the notes in (see NOTES_DATABASE) */
function deleteNotesDatabase(): Promise<void> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.deleteDatabase(NOTES_DATABASE);
    } catch {
      // No storage (or it's blocked), so Firestore kept nothing in it
      resolve();
      return;
    }
    // Once every tab has let go of it: Firestore stops when told its storage is being deleted
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/** Deletes Firestore's copy of the notes, and tells the other tabs (see NOTES_CLEARED_KEY) */
async function deleteCopy() {
  // A Firestore that another tab opens from now on waits for the deletion, so isn't stopped by it
  const clearedAt = Date.now();
  await deleteNotesDatabase();
  try {
    window.localStorage.setItem(NOTES_CLEARED_KEY, String(clearedAt));
  } catch {
    // Storage is blocked, so Firestore kept the notes in memory: no other tab used this copy
  }
}

/**
 * Stops Firestore, so the next use starts a new one. `clearCache` also deletes its copy of the notes
 * from this browser (see clearNotesCopy), which stops the other tabs' Firestore too (each starts again
 * when next used).
 */
export function closeFirebaseDb({ clearCache = false }: { clearCache?: boolean } = {}): Promise<void> {
  const open = dbPromise;
  dbPromise = null;
  const closing = dbClosing.then(async () => {
    const db = open && (await open.catch(() => null));
    if (db) {
      const { terminate } = await import('firebase/firestore');
      // Waiting writes aren't lost: they stay in the browser's storage, and go when Firestore next
      // starts. One stopped already (by another tab deleting the copy) can't be stopped again.
      await terminate(db).catch(() => {});
    }
    // Asked again now that nothing more can be written here: notes written in another tab since, or
    // someone signing in, keep the copy
    if (!clearCache || anyNotesWaiting() || (await someoneSignedIn())) return;
    await deleteCopy();
    // A Firestore stopping because of the deletion (another tab's, or this one's, told by another
    // tab's deletion) can still have a write to finish, which creates the storage again, empty of
    // notes, once it's gone. It's deleted again when that has had time to happen.
    void wait(1500).then(async () => {
      if (!(await notesDatabaseExists()) || anyNotesWaiting() || (await someoneSignedIn())) return;
      await deleteCopy().catch(() => {});
    });
  });
  // A Firestore that doesn't stop (another tab holding on to the storage, say) doesn't keep the next one waiting
  dbClosing = Promise.race([closing, wait(5000)]).catch(err => console.error('Firestore couldn’t be stopped:', err));
  return dbClosing;
}

/**
 * Deletes Firestore's copy of the notes from this browser once nobody is signed in: AuthProvider calls
 * it when the reader signs out (in this tab or another) and when Firebase ends the session itself.
 * Not while anyone's notes in it are still on their way to the server (see markNotesWaiting): then it
 * stays, and goes at a later sign-out, once they have gone.
 */
export async function clearNotesCopy(): Promise<void> {
  // Asked before Firestore is stopped: where the browser can't store notes, Firestore holds the waiting
  // ones in memory, and stopping it would lose them. Asked afresh by each call (one made just after a
  // reader is taken off the list mustn't get an earlier call's answer); only the deletion is shared.
  if (anyNotesWaiting() || (await someoneSignedIn())) return;
  clearingCopy ??= closeFirebaseDb({ clearCache: true }).finally(() => {
    clearingCopy = null;
  });
  return clearingCopy;
}

/**
 * Signs the reader out. Notes they wrote in this browser that haven't reached the server yet get a
 * moment to (online; offline they can't), for SIGN_OUT_WAIT_MS at most. Any still waiting then stay in
 * Firestore's copy and go the next time the reader signs in here; otherwise the copy is deleted once
 * they're signed out (see clearNotesCopy).
 */
export async function signOutOfFirebase(auth: Auth): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (uid) {
    const waiting = uid in waitingList();
    // Firestore open on this page answers at once when nothing is waiting. Starting one is worth the
    // wait only for notes on their way, and only online, where they can get there.
    if (waiting ? navigator.onLine !== false : dbPromise !== null) {
      const sent = await Promise.race([confirmNotesSent(uid), wait(SIGN_OUT_WAIT_MS).then(() => false)]);
      // Not through in time: they stay in the copy, to go at the next sign-in here
      if (!sent) markNotesWaiting(uid);
    }
  }
  const { signOut } = await import('firebase/auth');
  await signOut(auth);
}
