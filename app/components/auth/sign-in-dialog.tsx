'use client';
import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2 } from 'lucide-react';
import { useAuth, authErrorMessage } from './auth-provider';
import { StarGlyph } from '@/app/components/ornaments';

type Mode = 'signin' | 'create' | 'reset';

/** Google's "G", as its sign-in branding asks */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false" className="sign-in__google-mark">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/**
 * Sign in with Google or an email and password, or create an account. `initialError` explains a
 * sign-in that failed on Google's page (after the pop-up was blocked and the page went there); the
 * provider opens a new dialog for each such message.
 */
export default function SignInDialog({ onClose, initialError = null }: { onClose: () => void; initialError?: string | null }) {
  const { configured, user, signInWithGoogle, signInWithEmail, createAccount, resetPassword } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const id = useId();

  // Signing in (in any way) closes the dialog
  useEffect(() => {
    if (user) onClose();
  }, [user, onClose]);

  // Modal: the page behind is inert, focus starts inside and goes back where it was on close
  useEffect(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const host = panel?.closest('.sign-in') as HTMLElement | null;
    const others = Array.from(document.body.children).filter(el => el !== host && !el.hasAttribute('inert')) as HTMLElement[];
    others.forEach(el => el.setAttribute('inert', ''));
    requestAnimationFrame(() => panel?.querySelector<HTMLElement>('button.sign-in__google, input')?.focus());
    const onKey = (event: KeyboardEvent) => {
      // Not while an input method is composing a word, where Escape cancels the word (Safari reports
      // that Escape after the composition ends, marked with keyCode 229)
      if (event.key === 'Escape' && !event.isComposing && event.keyCode !== 229) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      others.forEach(el => el.removeAttribute('inert'));
      document.removeEventListener('keydown', onKey);
      // Signing in can replace the button the dialog was opened from (the notes panel's Sign in
      // becomes its note box), so fall back to the note box, then the header's account button
      const opener = returnFocus.current;
      const target = opener && opener !== document.body && opener.isConnected
        ? opener
        : document.querySelector<HTMLElement>('#notes-panel textarea') ?? document.querySelector<HTMLElement>('.header__account-btn');
      target?.focus();
    };
  }, [onClose]);

  const run = async (action: () => Promise<void>, done?: string) => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await action();
      if (done) setInfo(done);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (mode === 'reset') {
      run(() => resetPassword(email), 'If there’s an account with that email, a link to reset the password is on its way.');
    } else if (mode === 'create') {
      run(() => createAccount(name, email, password));
    } else {
      run(() => signInWithEmail(email, password));
    }
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setInfo(null);
  };

  const title = mode === 'create' ? 'Create an account' : mode === 'reset' ? 'Reset your password' : 'Sign in';

  return createPortal(
    <div className="sign-in">
      <div className="sign-in__backdrop" onClick={onClose} />
      <div ref={panelRef} className="sign-in__panel" role="dialog" aria-modal="true" aria-labelledby={`${id}title`}>
        <button type="button" className="sign-in__close" onClick={onClose} aria-label="Close">
          <X aria-hidden="true" />
        </button>

        <div className="sign-in__head">
          <StarGlyph className="sign-in__star" />
          <h2 id={`${id}title`} className="sign-in__title">{title}</h2>
          <p className="sign-in__lead">
            {mode === 'reset'
              ? 'Enter your email and we’ll send a link to choose a new password.'
              : 'Keep your own notes on any oration, letter or saying, and on any paragraph of them.'}
          </p>
        </div>

        {!configured ? (
          <p className="sign-in__notice">
            Sign-in isn’t connected yet. Once the Firebase keys are added (see FIREBASE_SETUP.md), this is where readers
            sign in with Google or with an email and password.
          </p>
        ) : (
          <>
            {mode !== 'reset' && (
              <>
                <button
                  type="button"
                  className="sign-in__google"
                  onClick={() => run(signInWithGoogle)}
                  disabled={busy}
                >
                  <GoogleMark /> Continue with Google
                </button>
                <div className="sign-in__or" aria-hidden="true"><span>or</span></div>
                {/* A switch between two forms, as the search page's filters are; the dialog's heading names the one shown */}
                <div className="sign-in__tabs" role="group" aria-label="Email sign-in">
                  <button
                    type="button"
                    aria-pressed={mode === 'signin'}
                    className={`sign-in__tab ${mode === 'signin' ? 'sign-in__tab--active' : ''}`}
                    onClick={() => switchMode('signin')}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === 'create'}
                    className={`sign-in__tab ${mode === 'create' ? 'sign-in__tab--active' : ''}`}
                    onClick={() => switchMode('create')}
                  >
                    Create account
                  </button>
                </div>
              </>
            )}

            <form className="sign-in__form" onSubmit={submit}>
              {mode === 'create' && (
                <label className="sign-in__field">
                  <span>Name</span>
                  <input type="text" value={name} onChange={e => setName(e.target.value)} autoComplete="name" />
                </label>
              )}
              <label className="sign-in__field">
                <span>Email</span>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required />
              </label>
              {mode !== 'reset' && (
                <label className="sign-in__field">
                  <span>Password</span>
                  <input
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                    minLength={6}
                    required
                  />
                </label>
              )}

              {error && <p className="sign-in__error" role="alert">{error}</p>}
              {info && <p className="sign-in__info" role="status">{info}</p>}

              <button type="submit" className="sign-in__submit" disabled={busy}>
                {busy && <Loader2 className="sign-in__spinner" aria-hidden="true" />}
                {mode === 'create' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'}
              </button>
            </form>

            <p className="sign-in__switch">
              {mode === 'reset' ? (
                <button type="button" onClick={() => switchMode('signin')}>Back to sign in</button>
              ) : mode === 'signin' ? (
                <button type="button" onClick={() => switchMode('reset')}>Forgot your password?</button>
              ) : null}
            </p>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
