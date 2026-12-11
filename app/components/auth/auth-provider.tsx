'use client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { User } from 'firebase/auth';
import {
  clearNotesCopy,
  forgetNotesWaiting,
  getFirebaseAuth,
  isFirebaseConfigured,
  isLoadFailure,
  sendWaitingNotes,
  signOutOfFirebase,
} from '@/lib/firebase';
import type { NoteDoc } from '@/app/components/notes/notes-store';
import SignInDialog from './sign-in-dialog';

export interface AuthUser {
  uid: string;
  name: string | null;
  email: string | null;
  photoURL: string | null;
}

interface AuthState {
  /** Accounts are shown: set up for this site (or running locally, to preview them) */
  enabled: boolean;
  /** The Firebase keys are set, so signing in can actually work */
  configured: boolean;
  /** Still finding out whether someone is signed in on this device */
  loading: boolean;
  user: AuthUser | null;
  /**
   * Loads sign-in if it hasn't loaded yet. It loads by itself only for readers signed in on this
   * device; for everyone else it waits until they open the sign-in dialog or their notes.
   */
  startAuth: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  createAccount: (name: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Signing out, which can wait a few seconds for notes on their way to reach the server */
  signingOut: boolean;
  /**
   * Deletes the signed-in reader's account. `first` (deleting their notes) runs once it's clear
   * Firebase will allow the deletion; it rejects with auth/requires-recent-login when it won't.
   */
  deleteAccount: (first?: () => Promise<void>) => Promise<void>;
  /** Opens the sign-in dialog from anywhere (the header, the notes panel) */
  openSignIn: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

const toAuthUser = (user: User, name?: string | null): AuthUser => ({
  uid: user.uid,
  name: name ?? user.displayName,
  email: user.email,
  photoURL: user.photoURL,
});

/** localStorage: someone is signed in on this device, so sign-in loads by itself on each visit */
const SIGNED_IN_KEY = 'nb-signed-in';
/** sessionStorage: a Google sign-in left for Google's page and comes back to this tab */
const REDIRECT_KEY = 'nb-google-redirect';

type StorageName = 'localStorage' | 'sessionStorage';

function readFlag(storage: StorageName, key: string): boolean {
  try {
    return window[storage].getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(storage: StorageName, key: string, on: boolean) {
  try {
    if (on) window[storage].setItem(key, '1');
    else window[storage].removeItem(key);
  } catch {
    // Storage is blocked: sign-in then loads only when the reader asks for it
  }
}

/** Back from Google's page without signing in: cancelled there, or the browser kept the sign-in from the site */
const REDIRECT_UNFINISHED = 'Signing in with Google didn’t finish. Please try again.';

/** Firebase deletes an account only within five minutes of signing in; this leaves time for the notes */
const RECENT_SIGN_IN_MS = 4 * 60 * 1000;

// Notes the server turned down. A note is saved on this device at once and reaches the server when
// it can, offline much later. If the server then turns it down (rare: say, the note was deleted on
// another device while it was being edited offline), Firestore undoes it, by which time the reader
// may have moved on to another page. Its text is kept here, outside any page, until the text it was
// written on is open and puts it back in a note box (see doc-notes.tsx); until then the header says
// so (see account-menu.tsx). Kept only while this page is open.

export interface TurnedDownNote {
  /** Higher for each one kept */
  id: number;
  uid: string;
  doc: NoteDoc;
  /** The note that was being changed, or null for a new note */
  noteId: string | null;
  /** Where it was written: the notes panel's box, or the one under its paragraph */
  box: 'panel' | 'paragraph';
  /** Where the note is pinned, in the shared numbering (see renumber in notes-store.ts) */
  paragraph: string | null;
  body: string;
  /** Firestore's reason, such as 'not-found' (the note was deleted elsewhere) */
  code: string;
}

let turnedDown: TurnedDownNote[] = [];
let lastTurnedDownId = 0;
const turnedDownListeners = new Set<() => void>();
const NONE_TURNED_DOWN: TurnedDownNote[] = [];

function setTurnedDown(next: TurnedDownNote[]) {
  turnedDown = next;
  turnedDownListeners.forEach(listener => listener());
}

export function keepTurnedDownNote(note: Omit<TurnedDownNote, 'id'>) {
  setTurnedDown([...turnedDown, { ...note, id: ++lastTurnedDownId }]);
}

/** Takes the reader's turned-down notes on one text out of the list, to put back in its note boxes */
export function takeTurnedDownNotes(uid: string, docKey: string): TurnedDownNote[] {
  const taken = turnedDown.filter(note => note.uid === uid && note.doc.docKey === docKey);
  if (taken.length) setTurnedDown(turnedDown.filter(note => !taken.includes(note)));
  return taken;
}

export function subscribeTurnedDownNotes(listener: () => void): () => void {
  turnedDownListeners.add(listener);
  return () => {
    turnedDownListeners.delete(listener);
  };
}

/** The reader's notes that the server turned down, on texts that aren't open */
export function useTurnedDownNotes(uid: string | null): TurnedDownNote[] {
  const all = useSyncExternalStore(subscribeTurnedDownNotes, () => turnedDown, () => NONE_TURNED_DOWN);
  return useMemo(() => (uid ? all.filter(note => note.uid === uid) : NONE_TURNED_DOWN), [all, uid]);
}

/**
 * Signed-in state for the whole site. Firebase loads only for readers who use accounts: at idle for
 * someone signed in on this device (or coming back from Google's sign-in page), otherwise when the
 * reader opens the sign-in dialog or their notes.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const enabled = isFirebaseConfigured || process.env.NODE_ENV !== 'production';
  const [user, setUser] = useState<AuthUser | null>(null);
  // True on the server and the first render, where storage can't be read; the effect below then
  // keeps it true only while a sign-in on this device is being checked
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  /** Changed to open the dialog afresh (not still waiting on an earlier sign-in) */
  const [dialogKey, setDialogKey] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  /** Who the listener last heard was signed in: undefined until it has heard */
  const lastUid = useRef<string | null | undefined>(undefined);
  /** Sign-in has been asked for, so a failed load is tried again when the connection is back */
  const wanted = useRef(false);
  /** The listener is attached, or on its way */
  const started = useRef(false);
  /** Changes when the provider unmounts, so a load that finishes late is dropped */
  const generation = useRef(0);
  const unsubscribe = useRef<(() => void) | null>(null);

  /** Opens the sign-in dialog afresh, saying why a Google sign-in on Google's own page didn't work */
  const showSignInError = useCallback((message: string) => {
    setDialogError(message);
    setDialogKey(key => key + 1);
    setDialogOpen(true);
  }, []);

  const startAuth = useCallback(() => {
    if (!isFirebaseConfigured) return;
    wanted.current = true;
    if (started.current) return;
    started.current = true;
    const gen = generation.current;
    // Back from Google's sign-in page (the pop-up was blocked), still to be finished
    const redirected = readFlag('sessionStorage', REDIRECT_KEY);
    const signedIn = readFlag('localStorage', SIGNED_IN_KEY);
    if (redirected || signedIn) setLoading(true);
    // Someone not signed in here is opening sign-in or their notes, and may sign in with Google
    Promise.all([getFirebaseAuth({ forSignIn: !redirected && !signedIn }), import('firebase/auth')])
      .then(([auth, { onAuthStateChanged, getRedirectResult, browserPopupRedirectResolver }]) => {
        if (gen !== generation.current) return;
        let finishingRedirect = redirected;
        unsubscribe.current = onAuthStateChanged(auth, current => {
          // Signed out since the listener last heard: here, in another tab, or by Firebase ending the
          // session itself (the account deleted, or its password changed, elsewhere), which a page
          // opened since finds as nobody signed in where someone was
          const wasSignedIn = lastUid.current === undefined ? signedIn : lastUid.current !== null;
          lastUid.current = current?.uid ?? null;
          setUser(current ? toAuthUser(current) : null);
          writeFlag('localStorage', SIGNED_IN_KEY, !!current);
          // Notes left waiting in this browser at the last sign-out go now. The copy of the notes kept
          // in this browser goes with the session (see lib/firebase.ts).
          if (current) sendWaitingNotes(current.uid);
          else if (wasSignedIn) void clearNotesCopy();
          // While the redirect is finishing, "signed out" may only mean "not yet"
          if (current || !finishingRedirect) setLoading(false);
        });
        if (!redirected) return;
        writeFlag('sessionStorage', REDIRECT_KEY, false);
        // Finishes the sign-in (Google's scripts load for this). Errors from Google's page, such as
        // an address that isn't authorized yet, only show up here.
        getRedirectResult(auth, browserPopupRedirectResolver)
          .then(result => {
            if (!result && !auth.currentUser && gen === generation.current) showSignInError(REDIRECT_UNFINISHED);
          })
          .catch(err => {
            if (gen === generation.current) showSignInError(authErrorMessage(err));
          })
          .finally(() => {
            finishingRedirect = false;
            if (gen === generation.current) setLoading(false);
          });
      })
      .catch(err => {
        console.error('Sign-in could not start:', err);
        if (gen !== generation.current) return;
        // Not remembered: opening sign-in, or the connection coming back, tries again
        started.current = false;
        setLoading(false);
      });
  }, [showSignInError]);

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    let idle: number | undefined;
    if (readFlag('localStorage', SIGNED_IN_KEY) || readFlag('sessionStorage', REDIRECT_KEY)) {
      // Once the page is idle, so it doesn't compete with the page for the network or the main thread
      idle = typeof window.requestIdleCallback === 'function'
        ? window.requestIdleCallback(startAuth, { timeout: 2500 })
        : window.setTimeout(startAuth, 600);
    } else {
      // Nobody is signed in here: nothing loads until the reader asks for sign-in or their notes
      setLoading(false);
    }
    const onOnline = () => {
      if (wanted.current) startAuth();
    };
    // Signing in in another tab signs this one in too
    const onStorage = (event: StorageEvent) => {
      if (event.key === SIGNED_IN_KEY && event.newValue === '1') startAuth();
    };
    // Back from Google's page without signing in, to this page as the browser kept it, with its
    // dialog still waiting on the sign-in
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted || !readFlag('sessionStorage', REDIRECT_KEY)) return;
      writeFlag('sessionStorage', REDIRECT_KEY, false);
      showSignInError(REDIRECT_UNFINISHED);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      generation.current += 1;
      started.current = false;
      if (idle !== undefined) {
        if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idle);
        else window.clearTimeout(idle);
      }
      unsubscribe.current?.();
      unsubscribe.current = null;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [startAuth, showSignInError]);

  const signInWithGoogle = useCallback(async () => {
    startAuth();
    const [auth, { GoogleAuthProvider, signInWithPopup, signInWithRedirect, browserPopupRedirectResolver }] =
      await Promise.all([getFirebaseAuth(), import('firebase/auth')]);
    const provider = new GoogleAuthProvider();
    try {
      // Google's sign-in scripts load here, once a Google sign-in starts
      await signInWithPopup(auth, provider, browserPopupRedirectResolver);
    } catch (err: any) {
      if (err?.code !== 'auth/popup-blocked') throw err;
      // Some browsers block the pop-up; sign in by leaving for Google's page and coming back
      // instead. The flag has the page finish signing in on return, and show any error.
      writeFlag('sessionStorage', REDIRECT_KEY, true);
      try {
        await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
      } catch (redirectErr) {
        writeFlag('sessionStorage', REDIRECT_KEY, false);
        throw redirectErr;
      }
    }
  }, [startAuth]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    startAuth();
    const [auth, { signInWithEmailAndPassword }] = await Promise.all([getFirebaseAuth(), import('firebase/auth')]);
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, [startAuth]);

  const createAccount = useCallback(async (name: string, email: string, password: string) => {
    startAuth();
    const [auth, { createUserWithEmailAndPassword, updateProfile, sendEmailVerification }] = await Promise.all([getFirebaseAuth(), import('firebase/auth')]);
    const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const displayName = name.trim();
    if (displayName) {
      await updateProfile(credential.user, { displayName });
      // onAuthStateChanged fired before the name was set
      setUser(toAuthUser(credential.user, displayName));
    }
    sendEmailVerification(credential.user).catch(() => {});
  }, [startAuth]);

  const resetPassword = useCallback(async (email: string) => {
    const [auth, { sendPasswordResetEmail }] = await Promise.all([getFirebaseAuth(), import('firebase/auth')]);
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const signOut = useCallback(async () => {
    setSigningOut(true);
    try {
      // Notes on their way get a moment to reach the server first (see lib/firebase.ts)
      await signOutOfFirebase(await getFirebaseAuth());
      writeFlag('localStorage', SIGNED_IN_KEY, false);
    } finally {
      setSigningOut(false);
    }
  }, []);

  const deleteAccount = useCallback(async (first?: () => Promise<void>) => {
    const [auth, { deleteUser }] = await Promise.all([getFirebaseAuth(), import('firebase/auth')]);
    const current = auth.currentUser;
    if (!current) throw new Error('Not signed in');
    // Firebase deletes an account only soon after signing in. Check before deleting anything, so
    // the notes don't go while the account stays. A fresh token's issue time is the server's clock.
    const { authTime, issuedAtTime } = await current.getIdTokenResult(true);
    if (Date.parse(issuedAtTime) - Date.parse(authTime) > RECENT_SIGN_IN_MS) {
      throw Object.assign(new Error('Sign in again to delete the account'), { code: 'auth/requires-recent-login' });
    }
    await first?.();
    await deleteUser(current);
    // Signed out with it. Nothing of theirs can reach the server now, so the copy of the notes kept in
    // this browser goes, unless another reader's notes are waiting in it.
    forgetNotesWaiting(current.uid);
    void clearNotesCopy();
  }, []);

  const openSignIn = useCallback(() => {
    startAuth();
    setDialogError(null);
    setDialogOpen(true);
  }, [startAuth]);

  const closeSignIn = useCallback(() => {
    setDialogOpen(false);
    setDialogError(null);
  }, []);

  const value = useMemo<AuthState>(() => ({
    enabled,
    configured: isFirebaseConfigured,
    loading,
    user,
    startAuth,
    signInWithGoogle,
    signInWithEmail,
    createAccount,
    resetPassword,
    signOut,
    signingOut,
    deleteAccount,
    openSignIn,
  }), [enabled, loading, user, startAuth, signInWithGoogle, signInWithEmail, createAccount, resetPassword, signOut, signingOut, deleteAccount, openSignIn]);

  return (
    <AuthContext.Provider value={value}>
      {children}
      {enabled && dialogOpen && <SignInDialog key={dialogKey} onClose={closeSignIn} initialError={dialogError} />}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

/** Firebase's error codes, in words a reader can act on */
export function authErrorMessage(error: unknown): string {
  if (isLoadFailure(error)) return 'Sign-in couldn’t load. Please reload the page and try again.';
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'That email and password don’t match an account.';
    case 'auth/invalid-email':
      return 'That email address doesn’t look right.';
    case 'auth/email-already-in-use':
      return 'There’s already an account with that email. Sign in instead.';
    case 'auth/account-exists-with-different-credential':
      return 'There’s already an account with that email. Sign in with your email and password instead.';
    case 'auth/weak-password':
      return 'Choose a password of at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'The Google window was closed before signing in finished.';
    case 'auth/network-request-failed':
      return 'Couldn’t reach the sign-in service. Check your connection.';
    case 'auth/operation-not-allowed':
      return 'This way of signing in isn’t turned on for the site yet.';
    case 'auth/unauthorized-domain':
      return 'Signing in isn’t allowed from this address yet (add it to the authorized domains in Firebase).';
    case 'auth/requires-recent-login':
      return 'For your security, please sign in again first.';
    default:
      return 'Something went wrong. Please try again.';
  }
}
