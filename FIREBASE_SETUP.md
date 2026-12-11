# Accounts and notes (Firebase)

Readers can sign in with Google or with an email and password, then keep notes on any oration, letter
or saying, either on the whole text or pinned to a paragraph. Notes are stored in Firestore at
`users/{uid}/notes/{noteId}`, and `firestore.rules` lets each reader read and write only their own.

On the live site, sign-in and notes show only in a deployment that includes this code and was built after
the `NEXT_PUBLIC_FIREBASE_*` variables were set in Vercel (see *Still to do* below); without the variables
they stay hidden. Locally (`npm run dev`) they always show. With the keys in `.env.local`, as now, signing
in uses the real project, so accounts and notes made locally are real ones, in the live database; open the
site at `localhost`, not `127.0.0.1`, which isn't an authorized domain. Without the keys, the screens show
but signing in says it isn't connected yet. To try accounts without touching the real project, use the
emulators (see *Trying it locally with the emulators* below).

## This site's project

Steps 1 to 5 below have been done for the project **`nahj-al-balaghah-web`** ("Nahj al-Balaghah"), on the
free Spark plan, along with the `.env.local` half of step 6 and the Google Cloud half of step 7:
[Firebase console](https://console.firebase.google.com/project/nahj-al-balaghah-web). The Vercel halves are
under *Still to do*.

- Web app *Nahj al-Balaghah*. Its config values are in `.env.local`, which isn't committed.
- Firestore `(default)` database in `eur3` (Europe), with `firestore.rules` published; `firebase.json` names
  the location too. A database's location can't be changed, but while it holds no notes it can be deleted
  (delete protection is off) and created again elsewhere, such as `nam5` (United States): create the new one
  in the console first, then set its `location` in `firebase.json` and publish the rules again. (A
  `firebase deploy` that finds no `(default)` database creates one itself, at `firebase.json`'s `location`.)
- Sign-in: Email/Password (Email link off) and Google are on. `nahjalbalaghah.vercel.app` is an authorized
  domain, and `https://nahjalbalaghah.vercel.app/__/auth/handler` is a redirect URI of the OAuth client.
  Google's consent screen (*Google Auth Platform → Audience*) is *In production* for *External* users, so
  anyone with a Google account can sign in.
- The public-facing name is *Nahj al-Balaghah*, which Firebase's emails use. Google's own sign-in screen shows
  the site's address instead, unless Google verifies the app's branding.
- The support email, which Google can show to people signing in with Google, is for now the project owner's
  own Google address. To change it: *Project settings → General → Public settings → Support email* (the
  pencil), then check that *Google Auth Platform → Branding → User support email* shows the new address too.
  Both offer only the address of the Google account signed in to the console and the Google Groups that
  account manages. To use another address, make it a Google Group that account manages, or give that
  address's Google account access to the project (*Project settings → Users and permissions*) and change the
  setting while signed in as it.
- `.firebaserc` names the project, so Firebase CLI commands run in this folder act on it without `--project`.
  With this `firebase.json`, a plain `firebase deploy` publishes only `firestore.rules` (whatever the local
  file says at the time). `.firebaserc` holds only the project ID, which the site shows anyway, so it is safe
  to commit. The emulator command below passes `--project demo-nahj` to stay off the real project.
- Nothing is deployed to Firebase Hosting, and nothing needs to be. The project's default Hosting site has no
  release, so `<project>.firebaseapp.com/__/firebase/init.json` answers 404, and Firebase's sign-in page
  carries on without it. Firebase still serves its own `/__/auth/` pages there: the sign-in handler, and the
  page the verification and password-reset emails link to.

### Still to do

1. **Vercel** (steps 6 and 7): under *Project → Settings → Environment Variables*, add the six
   `NEXT_PUBLIC_FIREBASE_*` values from `.env.local` for **Production** only, but with
   `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` set to `nahjalbalaghah.vercel.app` (the host name alone: no `https://`,
   no trailing `/`). Preview deployments have other addresses, which aren't authorized domains, and without
   the variables sign-in stays hidden there.
2. **Deploy.** The values are read when the site is built, so they take effect only in a deployment built
   after they're added that also includes the accounts and notes code; until that code is on `main`, the live
   site has none of it. Without the API key, auth domain, project ID or app ID, sign-in stays hidden. Copy the
   values exactly: the `/__/auth/…` pass-through in `next.config.ts` is built from the project ID, so a
   mistyped one would break Google sign-in.
3. **Check.** After that deployment, `https://nahjalbalaghah.vercel.app/__/auth/handler` should answer 200
   (Firebase's sign-in page, passed on by `next.config.ts`), and the account button should show in the
   header. Then sign in once with Google, once with Google with pop-ups blocked (the redirect way, best
   tried in Safari or Firefox), and once with an email and password.
4. **Support email:** switch it to the real contact address when there is one (see above).

## One-time setup

1. **Create the project.** At <https://console.firebase.google.com>, add a project (Google Analytics isn't
   needed). Under *Project settings → General → Your apps*, add a **Web** app and copy its config values.

2. **Turn on sign-in.** *Build → Authentication → Get started → Sign-in method*:
   - Enable **Email/Password** (the first switch; leave "Email link" off).
   - Enable **Google**, and choose the support email shown to people signing in.

3. **Allow the site's addresses.** *Authentication → Settings → Authorized domains*: add
   `nahjalbalaghah.vercel.app` and any custom domain. `localhost` is there already.

4. **Create the database.** *Build → Firestore Database → Create database*, in production mode, in a
   region near most readers.

5. **Publish the rules.** *Firestore → Rules*: replace the contents with `firestore.rules` from this repo
   and press **Publish**. (Or, with the Firebase CLI: `firebase deploy --only firestore:rules`, which
   deploys to the project `.firebaserc` names.)

6. **Add the keys.** Copy `.env.example` to `.env.local` and fill in the values from step 1. Add the same six
   variables in Vercel under *Project → Settings → Environment Variables*, for **Production** only and with
   `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` changed as in step 7, then redeploy. The `NEXT_PUBLIC_` values
   identify the project and are meant to be public; the rules protect the data.

7. **Sign in through the site's own address.** In Vercel, set `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` to the
   site's domain (`nahjalbalaghah.vercel.app`, or the custom domain) rather than `<project>.firebaseapp.com`.
   The site passes `/__/auth/…` on to Firebase (see `next.config.ts`). Then, in the
   [Google Cloud console](https://console.cloud.google.com/apis/credentials?project=nahj-al-balaghah-web)
   for the same project, open the OAuth client named *Web client (auto created by Google Service)* and add
   `https://<the host set in NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN>/__/auth/handler` under *Authorized redirect
   URIs*: for example `https://nahjalbalaghah.vercel.app/__/auth/handler`, or the custom domain's if that is
   the one set. Google turns sign-in down (`redirect_uri_mismatch`) for a host that isn't listed
   (`<project>.firebaseapp.com` is listed already). A change there can take from a few minutes to a few
   hours to apply.

   The auth domain helps only on its own host, so serve the site from one address and redirect the other
   to it (in Vercel, *Project → Settings → Domains*). On any other address that serves the site (it still
   needs to be listed in step 3), sign-in works as if this step were skipped, as described next.

   Without this, Google sign-in still works through its pop-up, but when a browser blocks the pop-up the
   site signs in by redirecting instead, and Safari, Firefox and Chrome lose that sign-in because they keep
   another site's storage apart. Phones and Safari block the pop-up more often, so this matters most
   there. Keep `<project>.firebaseapp.com` in `.env.local` for local development.

## Trying it locally with the emulators

To try accounts and notes without touching the real project, with the
[Firebase CLI](https://firebase.google.com/docs/cli) and Java 21 or later installed (firebase-tools 15
refuses older Java):

```
firebase emulators:start --project demo-nahj
```

Keep `--project demo-nahj`: without it the CLI uses the real project `.firebaserc` names. Then, in
`.env.local`, comment out the six real keys and uncomment `NEXT_PUBLIC_FIREBASE_EMULATORS=true`, and restart
`npm run dev`. Accounts and notes go to the local emulators (nothing reaches a real project), and
`firestore.rules` is applied as it will be live. To go back to the real project, undo both changes and
restart `npm run dev` again.

## Notes on behaviour

- Notes belong to a text, not to one edition: a note on Oration 12 shows in both Qutbuddin editions,
  which share numbering. Milani's Oration 1 is numbered 4.1 in the CMS; its notes (and pinned paragraphs)
  are kept under Qutbuddin's 1.1, as manuscripts are. ʿAṭṭār numbers the texts on its own, so its notes
  are kept separately.
- A note is either on the whole text or pinned to a paragraph number (for example ¶ 1.12.3).
- *My notes* (`/notes`) lists every note, grouped by text, with links back to the paragraph. At the end of
  the page a reader can delete their account and all their notes. Firebase allows that only within a few
  minutes of signing in, so the page asks them to sign in again first when needed.
- New email accounts get a verification email; notes work before it is confirmed.
- The Firebase SDK loads only for readers who use accounts: on each visit for someone signed in on this
  device (a `nb-signed-in` flag in localStorage), otherwise when the reader opens sign-in or their notes.
  Google's own sign-in scripts load when a Google sign-in starts; on phones and in Safari, as soon as the
  reader opens sign-in or their notes, so that Google's sign-in window can open straight from their tap.
- If the Google sign-in window is blocked, the site signs in by redirecting instead. When the reader comes
  back, any error from Google's page, or a sign-in that didn't finish, is shown in the sign-in dialog.
- Notes save on the device straight away and reach Firestore when there's a connection; until then they're
  marked *Not synced yet*. While the reader is signed in, Firestore keeps a copy of their notes in the
  browser's storage (its persistent IndexedDB cache, shared by the site's open tabs), so notes show offline
  and one saved offline outlasts a reload or a closed tab. Where the browser can't store data (some private
  windows), Firestore keeps them in memory instead. A page can't tell which, so whenever it has notes that
  haven't reached Firestore, the browser asks before it's closed or reloaded (browsers that ask at all;
  phones mostly don't), even where the notes are safe in its storage.
- Each reader with notes written in the browser that may not have reached Firestore is listed in
  localStorage (`nb-notes-waiting`) until Firestore says they have (`waitForPendingWrites`, asked after
  each save, at sign-out and at sign-in). The copy is deleted when nobody is signed in any more: after a
  sign-out in any tab, after the account is deleted, and when Firebase ends a session itself (the account
  deleted or its password changed elsewhere), which a page notices then or on the next visit. Never while
  anyone is listed, though: on a shared computer one reader's sign-out mustn't delete another's unsent
  notes. Those go through the next time their reader signs in there, and a later sign-out deletes the copy.
- The copy is Firestore's IndexedDB database (`firestore/[DEFAULT]/<project-id>/main`), deleted directly,
  so that works offline and needs no Firestore code on a page that hasn't loaded it. Deleting it stops
  Firestore in the site's other tabs; an `nb-notes-cleared` time in localStorage tells them to start it again.
- Signing out first gives notes on their way to Firestore up to 3 seconds to arrive, while the account
  button shows that it's signing out. With nothing waiting, or offline, it signs out at once.
- Until the server has answered, a list of notes holds only what this browser kept, so the notes panel and
  *My notes* say the notes can't be reached (or keep loading) rather than "No notes yet".
- If the server turns a save down (rare: say, the note was deleted on another device while it was edited
  offline), the text goes back into a note box on its text. If the reader has moved on, the account button
  says so, with a link back, until the page is closed or reloaded.
