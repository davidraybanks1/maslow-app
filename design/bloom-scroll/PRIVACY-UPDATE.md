# Privacy update: The Bloom Scroll

Plain facts for the hosted privacy policy, taken from the code on main (Dec 2026). Each section ends with a **Source** line so you can check it.

The app links to its policy at **https://loamdaybook.com/privacy** (and terms at https://loamdaybook.com/terms).
Source: `src/components/ProfileMenu.jsx` (lines ~342-343).

Two limits on what this audit could check:
- The repo does not contain the original `CREATE TABLE` statements for the older tables, the storage bucket policies, or the RPCs `save_canvas`, `append_note_history` and `reorder_note_deck`. Columns for those tables are taken from what the app reads and writes. Storage read rules are taken from migration comments. Check both in the Supabase dashboard (queries at the end of section 6).
- Nothing here was checked against the live database.

---

## 1. What we store about you

Everything is stored in one Supabase project, tied to your account. Row-level security means each person can read and write only their own rows. The older iOS builds use the same database.

**Your account (Supabase Auth).** Your email address and your sign-in details. Passwords are handled by Supabase Auth; the app never stores them itself. You can also sign in with a one-time code sent by email.

**Your profile (`users`).** Email, your name (optional), when you joined and when you finished onboarding, and:
- `canvas`: which of your needs sit in which mode.
- `custom_needs`: needs you named yourself.
- `mandala`: your "middle" line, its earlier versions with dates, and the needs you set "on the bench".
- `onboarding_picks`: which onboarding pictures you swiped yes or no to, and whether you kept or changed the result. This is only saved if you used the picture deck.
- Your note to self, and `note_history` (older wording of notes you edited or removed).
- Reminder settings: whether reminders are on, your mood check-in times, which kinds of practice notifications you want, how often you declined a reminder offer, and when you saw the tour or the notification prompt.
- `practices`: an older copy of your practice list kept for older app builds.
- An old `phone` column from the retired text-message feature. It was cleared for everyone in Oct 2026 and the app no longer writes to it.

**Your journal (`journal`).** One row for each thing you write or capture:
- `entry`: your words. `date_key`, `slot`, `created_at`: when you wrote it.
- `kind`: entry, photo, screenshot, link or quote.
- `lens`: calm, confident or curious, if you chose one.
- `need_id`, `custom`, `state`: the need or tag you filed it under.
- `mood_band`, `mood_feeling`: the mood you were in when you wrote it.
- `on_today`: your "today" dot.
- `image_url`: a pointer to your photo, screenshot or link preview image in private storage (see section 2).
- `link_url`, `link_title`: a link's address, and the line you wrote about it (or a quote's source).
- `overlay`: the words and marks you placed on a photo, stored as data (see section 4).
- `quoted_text`, `quoted_date`: an earlier entry you quoted.
- `shape`: which writing room you used. `favorite`, `revisit`, `revisit_marked_at`, `revisit_question`: your flags, and the question you left for later.

**Rewrites (`rewrites`).** What you wrote about the things you pinned to a need or to your middle: which items you pinned (up to 5), your text, your one-line summary, and when.

**Notes to self (`note_deck`).** Your note cards: text, an optional photo, their order, and when you archived them.

**Moods (`moods`).** Your mood check-ins: the date, which check-in it was, the mood, an optional feeling and an optional note.

**Practices (`practices`).** Your practices: name, need, type, settings (targets, timer minutes, checklist items and their reminder times), whether a reminder is on and at what time, and when it was archived.

**Check-ins (`checkins`).** Each time you mark a practice done: date, time, practice and need, mode, a count, and optional detail (minutes, which checklist items, a stretch level).

**Debriefs (`debriefs`, `debrief_types`).** Debriefs you wrote: date, your text, the categories you picked, the steps you completed. Also your own debrief categories (name and colour).

**Custom tags (`custom_tags`).** Tags you created.

**Older tables.** The account-deletion function also clears `journal_backup`, `practice_merges`, `weekly_reviews`, `intentions` and `feelings`. The current app does not read or write these. They hold data from earlier versions only.

**On your device.** Drafts you haven't saved, your settings cache and your progress for the day are kept in the app's local storage. They are cleared when you sign out or delete your account.

> **Source:** columns from `supabase/migrations/20261016172826_practice_types.sql`, `20261016202004_custom_needs.sql`, `20261017000001_harden_db.sql` (phone cleared, length limits), `20261019000001_journal_shapes.sql`, `20261218000001_bloom_journal.sql`, `20261218000002_bloom_mandala_rewrites.sql`, `20261218000003_onboarding_picks.sql`; older columns from reads and writes in `src/lib/store.js` (`restoreFromSupabase` ~l.184-243, `PRACTICE_COLS` l.182, `loadScroll`/`SCROLL_BASE` ~l.1099, `addCapture`, mood upsert ~l.746, `saveDebrief` ~l.1512, `saveDebriefType` ~l.1543, note deck ~l.1360-1420) and `src/screens/Onboarding/OnboardingAccount.jsx` (profile row ~l.88). Legacy tables listed in `purge_user_data`. Local data from `clearLocalSession` / `wipeLocalData` in `src/lib/store.js` (~l.1664-1710). Sign-in methods: `src/screens/SignIn.jsx`, `src/components/OtpSignInBlock.jsx`.

---

## 2. Photos and screenshots

- Photos, screenshots, link preview images, note-card photos and charts you attach are uploaded to a **private** storage bucket called `note-images`. Each person's files go in a folder named after their account id.
- Before upload, a large photo is resized on your phone (longest side 2000px, JPEG). Small photos are uploaded as they are. The photo in your camera roll is never changed.
- The bucket is not public. To show a photo, the app asks for a **signed link that expires after 1 hour** (the app reuses one for about 55 minutes). Only your own account can get a link for your folder.
- Deleting an entry or a note card also deletes its photo.
- A photo is uploaded as soon as you pick it, before you save. If you then discard the draft or pick a different photo, the first upload stays in your private folder until you delete your account.
- Photos that are small enough to be uploaded unchanged keep any metadata in the file, such as the location your camera stored. Resized photos are redrawn and have no metadata.

> **Source:** `uploadNoteImage`, `signedNoteImageUrl` (`SIGN_TTL_S = 3600`, cache = TTL − 300s), `removeStorageImage`, `deleteJournalEntry`, `deleteNoteDeckCard` in `src/lib/store.js` (~l.1394-1470, 1258); `src/components/SignedImg.jsx`; `src/lib/imageResize.js`; bucket made private in `supabase/migrations/20261017000002_private_note_images.sql`. Owner-only reads rely on a policy named "note-images owner read", mentioned in that migration's comment. **The policy itself is not in the repo, so check it in the dashboard.** Upload at pick time: `onFile` in `src/screens/write/BloomWrite.jsx` (~l.105).

---

## 3. Links

- For a link, we store only: the **address**, **the line you wrote** about it, and an **optional preview image you chose** (uploaded like a photo).
- The app never visits the page, fetches its text, reads its title or preview tags, or stores anything from it. The page only loads if you tap the link, and then it opens in your browser.

> **Source:** `capturePayload` / `normalizeUrl` in `src/lib/capture.js` (header comment: "The app never fetches the page"); migration comment in `20261218000001_bloom_journal.sql`; link opened as plain `<a href target="_blank">` in `src/screens/scroll/ScrollDetail.jsx` l.111. Grep of `src/` for `fetch(`, `axios`, `XMLHttpRequest`, `og:`, `opengraph`, `favicon`, `microlink`, `iframely`: the only `fetch(` is the account-deletion call. The only edge function is `supabase/functions/delete-account`.

---

## 4. Words and marks on photos

- Text and marks you add to a photo (headlines, labels, notes, highlighter, underline, box, spotlight) are saved as a small piece of data with the entry: the words, style, colour and position.
- The photo itself is never changed. The app draws the words and marks over it each time it is shown. No flattened copy is made.
- The app uses a screenshot library (html-to-image) for one thing only: when you open the composer, it can turn the **app's own charts** you scrolled past into small pictures. If you attach one to an entry, that picture is uploaded to your private folder like any photo. It is never used on your photos or on overlays.

> **Source:** `updateScrollItem` in `src/lib/store.js` ("text and marks only; image_url is never written"); `src/lib/overlay.js` (`cleanOverlay`); rendering in `src/components/bloom/ImageWithOverlay.jsx` and `OverlayEditor.jsx` (no canvas export or upload); overlay column in `20261218000001_bloom_journal.sql`. Only `html-to-image` use: `toBlob` in `src/components/GlobalComposer.jsx` l.134, uploaded at l.257-258.

---

## 5. What the app does and does not do

**Present (say so in the policy):**
- **Crash and error reporting: Sentry** (`@sentry/capacitor`, `@sentry/react`). It runs only in production builds and sends to `*.ingest.us.sentry.io` (US). Sentry receives error reports with your **account id** (a random identifier, not your name or email), the app version, device and browser details, and the address paths of recent network requests (no query strings or request bodies). Default personal data collection is off. Screen recording (Replay), click and typing breadcrumbs, and console breadcrumbs are all off. Account deletion does not remove reports already sent to Sentry; they expire under Sentry's retention period.
- **Supabase** (database, sign-in, file storage, and the account-deletion function). Project host: `cttzlmsqnjltyuxxindz.supabase.co`. Check the project's region in the dashboard for the policy.
- **Local notifications only.** Reminders (mood check-in times, practice and checklist-item reminders, timer alarms) are scheduled on your phone using the system's local notifications. They carry your own practice names and are cancelled when you sign out or delete your account. There is no remote push, no push token, no APNs registration and no marketing notification.

**Not present (checked):**
- No analytics or tracking SDKs: none of PostHog, Mixpanel, Amplitude, Firebase, Google Analytics/gtag, Segment, Bugsnag, Datadog, Vercel Analytics, Plausible, Hotjar or Clarity are in `package.json` or `src/`.
- No ads.
- No AI or language-model calls (no Anthropic, OpenAI or similar). Nothing you write is sent to a model, and no text is suggested for your middle or rewrites.
- No third-party web fonts at runtime. Fonts are bundled with the app. (The service worker has caching rules for Google Fonts left over from earlier, but nothing loads from it.)
- The onboarding photos are bundled with the app; Unsplash is only linked as a photo credit in a developer-only preview screen. It is not contacted.
- No sale or sharing of data with advertisers or data brokers.

**Every external host found in the app:**
| Host | Why |
|---|---|
| `cttzlmsqnjltyuxxindz.supabase.co` | Database, sign-in, storage, delete-account function |
| `o4511991512432640.ingest.us.sentry.io` | Crash/error reports (production only) |
| `loamdaybook.com` | Privacy and terms links (opened only when tapped) |
| any link you saved | Opened in your browser only when you tap it |
| `unsplash.com` | Photo credit links, dev-only screen (`/dev/deck`, `import.meta.env.DEV`) |
| `esm.sh` | Server side only: the delete-account edge function imports supabase-js from it. Not contacted by the app |

> **Source:** `package.json` dependencies; Sentry config in `src/main.jsx` l.12-45, `Sentry.setUser({ id })` in `src/lib/store.js` l.319, `captureException` in `src/App.jsx` l.47; Supabase host from `VITE_SUPABASE_URL` in `.env`, client in `src/lib/supabase.js`; notifications in `src/lib/native.js` (`LocalNotifications.schedule` l.184, l.262) and `cancelAllNotifications` in `src/lib/store.js`; no `@capacitor/push-notifications` in deps; no `aps-environment` in `ios/App/App` (read only). Host list from `grep -rhoE "https?://[a-zA-Z0-9.-]+" src index.html public`; fonts preloaded from `/fonts/` in `index.html`; Google Fonts rules in `vite.config.js`; Unsplash credits in `src/screens/Onboarding/flow/swipeDeck.js` and `src/screens/DeckPreview.jsx` (route DEV-only in `src/App.jsx` l.37, 333).

---

## 6. Deleting your account

**How it works.** In the app: profile menu → "delete account" → type DELETE. The app calls the `delete-account` edge function with your sign-in token. The function:
1. confirms who you are from the token (never from anything else in the request),
2. deletes every file in your `note-images/<your id>/` folder,
3. runs `purge_user_data(your id)`, which deletes your rows from every table in one transaction,
4. deletes your sign-in account from Supabase Auth.

The app then clears everything stored on the phone (local storage, IndexedDB, scheduled notifications) and signs you out. Older iOS builds call the same function, so they get the new behaviour too.

| Table / data | How removed |
|---|---|
| `auth.users` (email, sign-in) | Explicit: `auth.admin.deleteUser` in edge function |
| `users` (incl. `canvas`, `custom_needs`, `mandala`, `onboarding_picks`, `note_history`, `note_to_self`, reminder settings, legacy `practices`) | Explicit delete (columns go with the row) |
| `journal` (incl. `kind`, `lens`, `on_today`, `link_url`, `link_title`, `overlay`, `image_url`, `quoted_text`, `need_id`, `mood_band`, `shape`, `revisit_question` …) | Explicit delete |
| `rewrites` | Explicit delete **and** FK `user_id → users(id) ON DELETE CASCADE` |
| `note_deck` | Explicit delete (the minimum-3-cards trigger is bypassed for this) |
| `moods` | Explicit delete |
| `checkins` | Explicit delete |
| `practices` | Explicit delete |
| `debriefs`, `debrief_types` | Explicit delete |
| `custom_tags` | Explicit delete |
| `journal_backup`, `practice_merges`, `weekly_reviews`, `intentions`, `feelings` (legacy) | Explicit delete |
| Storage `note-images/<uid>/*` (photos, screenshots, link previews, note photos, charts, abandoned uploads) | Explicit: list + remove in edge function, before the DB purge. Upload paths are always flat `<uid>/<timestamp>.<ext>` (only one upload path in git history), so the one-level listing catches every file |
| On-device data and scheduled notifications | `wipeLocalData()` after a successful deletion |
| Sentry error reports | **Not removed** (outside the database; they expire under Sentry's retention) |

**Result: no table found in `src/` or `supabase/migrations/` is left behind.** Every table the app reads or writes (`checkins`, `custom_tags`, `debrief_types`, `debriefs`, `journal`, `moods`, `note_deck`, `practices`, `rewrites`, `users`) is in `purge_user_data`.

**Things to check (risks, not gaps found):**
1. `20261218000002_bloom_mandala_rewrites.sql` replaces `purge_user_data` with a version that also deletes `rewrites`. Until that migration is run, deletion still works. `rewrites` won't exist yet, and the old function never touches it. After it runs, the cascade covers rewrites as a backup.
2. The 2026-10 header says legacy tables are "wrapped in IF EXISTS", but they are plain `DELETE`s. If any of `journal_backup`, `practice_merges`, `weekly_reviews`, `intentions`, `feelings`, `debriefs`, `debrief_types`, `custom_tags` is ever dropped, **every account deletion would fail**. They must exist in production today, because deletion works. The optional hardening below removes this risk.
3. Supabase bucket and policy setup is not in the repo. Run this in the SQL editor to confirm that only the owner can read their folder:
   ```sql
   select policyname, cmd, roles, qual, with_check
   from pg_policies where schemaname = 'storage' and tablename = 'objects';
   select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'note-images';
   ```
4. To confirm nothing else holds user data, list every public table with a `user_id` column and compare it with the purge list:
   ```sql
   select table_name from information_schema.columns
   where table_schema = 'public' and column_name = 'user_id' order by 1;
   ```
   If this shows a table that isn't listed above, it is a gap. Add a `DELETE` for it in the function below.

**Optional hardening migration (for your approval; not written as a file, not run).** It is additive: same function name and signature, so the edge function and old builds are unchanged. Run it after `20261218000002`.

```sql
-- 2026121800000X_purge_user_data_guarded.sql  (proposal)
-- Same deletes as 20261218000002, but a table that no longer exists is skipped
-- instead of failing the whole account deletion.
CREATE OR REPLACE FUNCTION public.purge_user_data(p_user_id uuid)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public
AS $$
DECLARE
  t text;
BEGIN
  PERFORM set_config('app.bypass_deck_min', 'on', true);

  FOREACH t IN ARRAY ARRAY[
    'debriefs','debrief_types','custom_tags','moods','checkins','rewrites',
    'journal','journal_backup','practice_merges','practices','weekly_reviews',
    'intentions','feelings','note_deck'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DELETE FROM public.%I WHERE user_id = $1', t) USING p_user_id;
    END IF;
  END LOOP;

  DELETE FROM public.users WHERE id = p_user_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purge_user_data(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.purge_user_data(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.purge_user_data(uuid) FROM authenticated;
GRANT  EXECUTE ON FUNCTION public.purge_user_data(uuid) TO service_role;
```

Optional too: if `users.id` has no foreign key to `auth.users`, removing someone in the Supabase dashboard (not through the app) leaves their data behind. You can check and add one without rechecking old rows:

```sql
-- check
select conname, confdeltype from pg_constraint
where conrelid = 'public.users'::regclass and contype = 'f';
-- add only if none references auth.users ('c' = cascade)
ALTER TABLE public.users
  ADD CONSTRAINT users_id_auth_fk FOREIGN KEY (id)
  REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;
```
(This only cascades the `users` row and `rewrites`. Other tables reference `users` with NO ACTION, so a dashboard delete would then be **blocked** while those rows exist. That is safe, but deleting people from the dashboard would then need `purge_user_data` first. Leave this out if that would get in your way.)

> **Source:** UI `handleDeleteAccount` in `src/components/ProfileMenu.jsx` (~l.207-220); `deleteAccount`, `wipeLocalData` in `src/lib/store.js` (~l.1645-1690); `supabase/functions/delete-account/index.ts`; `supabase/config.toml` (`verify_jwt = true`); `supabase/migrations/20261010000003_purge_user_data.sql` (FK notes in header), `20261218000002_bloom_mandala_rewrites.sql` (updated purge + `rewrites` FK cascade); old stub dropped in `20261010000002_drop_delete_account_stub.sql`.

---

## 7. Wording for the policy (paste-ready)

**What we keep.** The Bloom Scroll keeps what you choose to put in it: your entries, photos and screenshots, links, quotes, notes to self, moods, practices and check-ins, your mandala and its middle line, and what you rewrite in your own words. We also keep your email address and name so you can sign in, and your reminder settings. All of this is stored with our database provider, Supabase, and only your account can read it.

**Photos and screenshots.** Pictures you add are stored in a private folder that only your account can open. The app shows them using links that expire after an hour. Large photos are resized on your phone before upload, and the photo on your phone is never changed. Words and marks you add to a picture are saved separately, as a small piece of data that sits on top of it. The picture itself is never edited.

**Links.** When you save a link we keep its address, the line you wrote about it, and a preview image only if you choose one. We never visit the page or keep any of its text.

**Reminders.** Reminders are scheduled on your phone. We don't send push notifications from a server, and we never send marketing notifications.

**Error reports.** If the app crashes or hits an error, a report goes to Sentry, our error-reporting service, so we can fix it. The report includes a random account id, the app version and device details. It never includes your name, email or anything you have written. We do not record your screen.

**What we don't do.** No ads, analytics trackers or AI. We never sell or share your data, and we never send what you write to an AI model. The app has no feed. Nobody else can see your scroll.

**Deleting your account.** You can delete your account at any time from the profile menu. This removes your sign-in, every entry, photo, link, mood, practice, check-in, note, rewrite and setting from our database and storage, and clears the app's data on your phone. Error reports already sent to Sentry are not linked to your name or email, and they expire on their own.

**Self-care, not medical care.** The Bloom Scroll is a journal and habit tool for self-care. It is not a medical device and does not diagnose, treat or replace care from a professional. Patterns it shows describe what you recorded. They are not advice.

*(Fill in before publishing: Supabase project region, Sentry data retention period, contact email.)*
