# Phase 29: code review of The Bloom Scroll

Reviewed at `5fec1d6` (after Phase 28c), 22 Dec 2026. Read-only: no product file was changed.
Method: eleven parallel readers, one per area. Each finding below was then checked against the code by a second read before it went in; anything I could not confirm was dropped or moved to Questions. Line numbers are at `5fec1d6`.

---

## 1. Summary

**Not yet. Yes after a short, named list of fixes.**

- The core path is careful: reading, writing a line, keeping a bloom, checking in.
- Saves are guarded against double taps, and drafts survive a failed save.
- Sentry is locked down well. Fonts are self-hosted. There are no analytics, and no secrets are in the repo.
- Three things must be fixed before strangers get the build:
  - the sound feature cannot work on a phone (Info.plist), and its rows may be rejected by the database (check constraint);
  - one person's drafts load into the next account signed in on the same phone.
- Then, in the first fix phase:
  - the shared-database photo deletion;
  - archived practices that keep ringing;
  - the check-in race;
  - EXIF/GPS on small photos;
  - "Streak ·" in delivered notifications.
- Everything else can follow during the test period.
- Nothing has been run on an iPhone. Treat every device finding as unverified until it has.

Counts: **3 blockers, 12 high, 35 medium, 30 low, 14 questions.**

---

## 2. Blockers and highs

### Blockers

**X1. Sound rows break the database's own `kind` check**
- **Where:** `supabase/migrations/20261218000001_bloom_journal.sql:30-32`; `src/lib/capture.js:109`. The column came in with Phase 14a.
- **What happens:**
  - `journal_kind_valid` allows only `'entry','photo','screenshot','link','quote'`.
  - The sound migration (`20261220000002_sound.sql`) adds the audio columns but never widens this check.
  - `soundPayload` writes `kind: 'sound'`. A `NOT VALID` check is still enforced on every new insert and update.
  - So if live matches the repo, every sound save fails and the person loses the clip.
- **How I know:**
  - I read both migrations.
  - `grep -rn journal_kind_valid supabase` finds only the 0001 file.
  - Every test stubs Supabase, and the Chromium harness accepts any POST, so nothing would have caught it.
- **Severity:** blocker if live matches the repo; drift if someone changed it by hand.
- **Fix:** A migration that drops and re-adds the check with `'sound'` (NOT VALID). If live was changed by hand, commit that as the migration.
- **Confidence:** sure about the repo. The live state needs `select pg_get_constraintdef(oid) from pg_constraint where conname = 'journal_kind_valid';` (see Q1).

**X2. No microphone usage description, so recording cannot start on a device**
- **Where:** `ios/App/App/Info.plist:50-53`. It has `NSCameraUsageDescription` and `NSPhotoLibraryUsageDescription` only.
- **What happens:**
  - `SoundSheet.jsx:178` calls `getUserMedia({ audio: true })`.
  - Capacitor grants the web view's media request (`WebViewDelegationHandler.swift:53-58`), which leaves the iOS privacy prompt as the only gate. Without the key, iOS refuses the capture or ends the app.
  - If it refuses, the sheet shows "the microphone is off for this app. turn it on in Settings". But Settings has no microphone switch for the app, so it is a dead end.
  - The two strings that do exist still say "Loam … a note to yourself".
- **How I know:** I read the plist; there is no other copy under `ios/`.
- **Severity:** blocker for sound, a headline capture type.
- **Fix:**
  - Add `NSMicrophoneUsageDescription`.
  - Reword the two existing strings for The Bloom Scroll.
  - This touches `ios/`, so it needs your go-ahead.
- **Confidence:** sure the key is missing. Whether iOS crashes the app or shows "denied" is likely-crash; a device run settles it.

**X3. Drafts survive sign-out and open in the next person's account**
- **Where:**
  - `src/lib/store.js:1835-1844` (`clearLocalSession`);
  - the keys at `src/screens/write/WordsSheet.jsx:15-16`, `src/screens/write/BloomWrite.jsx:20` and `src/screens/mandala/Rewrite.jsx:14`.
  - The keys came in with Phases 12 to 16.
- **What happens:**
  - Sign-out removes `maslow_state`, `loam.practiceProgress.v1`, the `loam_*` drafts and `guidanceDismissed_*`.
  - It does not remove `bloom_words_draft` (the words composer: text and quote source), `bloom_write_draft` (a photo or link draft: caption, image URL, tags) or `bloom_rewrite_draft`.
  - None of these keys includes a user id.
  - So person B signs in on the same phone, taps add → bloom → words, and sees person A's words. Tapping keep saves them into B's account.
  - `bloom.lineDraft.<uid>` and `bloom.anchorPractice.<uid>` are per-user, so they don't show to B, but A's private text stays on the device after sign-out.
- **How I know:**
  - I compared every `localStorage` key in `src/` against the removals in `clearLocalSession`.
  - Both the SIGNED_OUT handler (`store.js:337`) and `signOutEverywhere` (`:1849`) call only that function.
  - Account deletion is fine: `wipeLocalData` clears all storage.
- **Severity:** blocker (privacy: one person's writing shown to another).
- **Fix:** Clear every `bloom_*` and `bloom.*` key in `clearLocalSession`. Better, flip it to "clear everything except a short list of device flags", so the next new key can't be missed.
- **Confidence:** sure.

### High

**H1. Deleting a migrated anchor deletes the photo that older builds still show**
- **Where:** `supabase/migrations/20261223000002_notes_to_anchors.sql:26-37` (from Phase 26a); `src/lib/store.js:1483-1489` and `removeStorageImage`.
- **What happens:**
  - The migration copied each note's `image_url` into a new journal row, and left the `note_deck` row pointing at the same file.
  - When the person deletes that anchor in the new app, `deleteJournalEntry` removes the file from `note-images`.
  - Their card in App Store 1.0.1 or an older TestFlight build now shows a broken image.
- **How I know:** I traced the delete path. `source_note_id` is set on these rows and is never checked before the removal.
- **Fix:** Skip the storage removal when the row has a `source_note_id`, or when another row still references the same path.
- **Confidence:** sure.

**H2. Photos at or under 2000px are uploaded with their EXIF/GPS**
- **Where:** `src/lib/imageResize.js:36` (`if (scale === 1) return file`), `:49` (`blob.size >= file.size` returns the original), `:33` (a decode failure returns the original). The only image upload goes through `store.js:1567`.
- **What happens:**
  - Only photos that actually get scaled are re-encoded through the canvas, and only re-encoding strips metadata.
  - A photo ≤2000px on its long side goes up as the original file, with any location in it: a cropped photo, an edited one, one saved from Messages, a screenshot.
  - The bucket is private and the file is the person's own, so this is not a cross-user leak. But an anxiety journal holding the GPS of home is a real cost if a URL ever leaks.
- **How I know:** I read the function.
- **Fix:** Always re-encode drawable types through the canvas, whatever the size. Keep the original only for GIF.
- **Confidence:** sure about the code. Whether iOS's picker already strips location for `<input type=file>` is Q8.

**H3. Archived practices keep sending reminders and use up the three-reminder cap**
- **Where:**
  - `src/lib/native.js:99-104` (`groupReminders` filters only on `reminder_on`; checklists at `:139` do filter on `archived_at`);
  - `src/lib/store.js:525-547` (`archivePractice` never clears `reminder_on`);
  - `src/screens/Practices.jsx:57` (the count includes archived rows).
- **What happens:**
  - A practice archived with its reminder on rings every day ("Streak · walk"), with nothing on screen left to turn it off.
  - It also counts toward the three, so a person can be told "3 reminders is the maximum" with fewer than three visible.
- **How I know:** I traced `scheduleReminders` → `groupReminders(practicesDB)`.
- **Fix:** Skip archived rows in `groupReminders` and in the count, and clear `reminder_on` when archiving.
- **Confidence:** sure.

**H4. A tap made while a check-in is still saving is lost or comes back**
- **Where:** `src/lib/store.js:579-610` (`checkIn` makes a `pending_` entry), plus the early returns at `:632` (removeCheckin), `:658` (clearPracticeCheckins), `:681` (incrementCheckinCount) and `:715` (setCheckinDetail).
- **What happens:** On a slow connection:
  - check, then untap before the insert returns: the UI clears, but the insert still lands. After the next restore the practice is checked again, by nobody.
  - check, then ×2: the count of 2 is local only and is lost on reload.
  - a checklist tick or stretch level changed in that window never reaches the row.
- **How I know:** Each of the four functions returns early for `pending_` ids and nothing replays the change. The success handler only swaps the id.
- **Fix:** When the insert resolves, apply what changed in the meantime: delete it, set the count, or set the detail.
- **Confidence:** sure about the code path. How often it happens depends on the network.

**H5. The startup restore overwrites anything tapped while it runs**
- **Where:** `src/lib/store.js:286-290` and `:324` (`setState(restored)`).
- **What happens:**
  - A returning person sees the cached app at once, while `restoreFromSupabase` pages every check-in and mood.
  - A check-in made during that window can be missing from the server copy. `setState(restored)` replaces the whole state, and the insert's success handler then finds no pending id.
  - The tick disappears although it was saved, and tapping again makes a duplicate. Practice and canvas edits made in that window are lost the same way.
- **How I know:** The restore replaces state wholesale. No pending-write list exists.
- **Fix:** Merge: keep pending entries and anything changed after the restore began.
- **Confidence:** sure about the path. It's likely on a slow first load.

**H6. Data and Today give different percents for the same day**
- **Where:**
  - Today: `src/screens/Today.jsx:887` → `practicePercent` in `src/lib/todayBloom.js:36-45`.
  - Data: `src/screens/Data.jsx:202-207` (`dayCompPct`) and `src/lib/dataStats.js:90-99`.
- **What happens:**
  - Today counts distinct practices done per need, capped at the mode's number (3/2/1/1), over 13.
  - Data counts a need as met if it has any check, over the needs placed, with no caps.
  - One check on each of nine needs reads 100% on Data and 69% on Today.
  - The details are under area 4.
- **Fix:** Have Data and dataStats use `practicePercent` on that day's check-ins.
- **Confidence:** sure.

**H7. On a small phone, /line shows no line of writing while the keyboard is up**
- **Where:** `src/screens/write/LineWrite.module.css:79` (the panel is padded by `--kb`, with no max-height); `src/lib/keyboard.js:52`.
- **What happens:**
  - On an iPhone SE (667pt tall, keyboard with QuickType about 260pt), about 407pt is visible.
  - The top bar takes about 88, the stamp about 36, and the tags-plus-mood panel about 255. That leaves about 12pt for the field, against about 31pt for one line.
  - With "+ your tag" or "+ need" open, the field collapses to zero.
  - Separately, `--safe-bottom` is still added while the keyboard covers that strip, which wastes 34pt on Face ID phones.
- **How I know:** I added up the CSS. This is not measured.
- **Fix:**
  - Cap the panel's height and let it scroll, or collapse the tags to one row while the field has focus.
  - Drop safe-bottom when `--kb > 0`.
- **Confidence:** likely. A real SE settles it.

**H8. Delivered notifications still say "Streak ·" and "Skipping? ·", with stale numbers**
- **Where:** `src/lib/notifCopy.js:19-33`; `src/lib/native.js:244-255`.
- **What happens:**
  - The practice reminder title is `Streak · {label}` with "{n} days so far. Today makes {n+1}, if you're up for it.", or `Skipping? · {label}` with "{d} days since the last one…".
  - These are scheduled as repeating daily triggers (`schedule.on`), so the number is frozen at the time of scheduling.
  - Someone who stops opening the app hears "12 days so far" every day, or "3 days since the last one" forever.
  - Every string a person can receive is listed under area 6.
- **Fix:** Neutral copy for repeating reminders, or one-shot (`at:`) scheduling for anything with a count.
- **Confidence:** sure.

**H9. The tags screen is a full-screen overlay that isn't a dialog**
- **Where:** `src/components/ManageTags.jsx:64`.
- **What happens:**
  - The overlay has no role, no `aria-modal`, no label and no Escape handler.
  - Focus doesn't move in when it opens or come back when it closes.
  - A VoiceOver user who opens tags keeps reading Today under a z-index 200 overlay.
- **Fix:** Give it the same dialog handling as `Sheet` or `useSheet`.
- **Confidence:** sure.

**H10. The Today photo lightbox has an unnamed close and a silent image**
- **Where:** `src/screens/Today.jsx:1067-1070` (opened from `onImage` at `:972`).
- **What happens:**
  - The close button's text is `×` with no label, so VoiceOver says "multiplication sign".
  - The photo is `alt=""`.
  - There is no dialog role, no Escape and no focus move.
  - The faint global ring is invisible on the black overlay.
- **Fix:** Label the close control, use the entry text as alt, and add dialog handling.
- **Confidence:** sure.

**H11. Nothing runs the tests, the e2e specs have not run since October, and nothing tests RLS**
- **Where:** `package.json` (no `test` script; `prebuild` is lint, type and deck); `tests/e2e/*.spec.js`. There is no `.github/` and there are no hooks.
- **What happens:**
  - 735 unit tests pass, but only when someone remembers to run them.
  - The two Playwright specs skip themselves without credentials. Their last change is 2026-10-10, before the anchors, sound, rewrites and the delete-account v3 edge function.
  - `cross-user-isolation.spec.js` checks only localStorage and the profile text after a sign-out. It never tries B's token against A's rows.
- **Fix:**
  - Add a `test` script and run it in `prebuild`.
  - Add a `test:e2e` script against a staging project before each TestFlight build.
  - Make the isolation spec actually query A's rows and A's audio with B's token.
- **Confidence:** sure.

**H12. check:banned would not catch the copy the product rules ban**
- **Where:** `scripts/check-banned.mjs:20-32`.
- **What happens:**
  - It matches only "vibration" and "shapes", and only in same-line JSX text and a few attributes.
  - It skips `.js` string literals, `label=`, `left=`, `aria-label=`, JSX text on its own line, and any line starting `export`.
  - It passes today while live code has `Streak ·` (H8), "STREAKS & LULLS", "-DAY STREAK" and "filter streaks". These last three are only on the desktop Data screen.
- **Fix:** Scan all string literals and JSX text, using the list proposed under area 10, and add the check to `prebuild`.
- **Confidence:** sure.

---

## 3. Findings by area

### Area 1. Writing and saving

**What I checked:** every save path. **What is solid:**
- LineWrite, BloomWrite, WordsSheet, SoundSheet, ScrollEditForm, RetagSheet and /write all disable while saving, so a double tap makes one row.
- Text is kept on a failed save, and drafts clear only after success.
- Optimistic toggles (on today, anchor, markRead, check-in delete) roll back on error.
- Scroll delete asks twice and removes the files after the row.
- `continues_id` is `ON DELETE SET NULL`.

**Confirmed:** there is no offline handling of any kind. There is no `navigator.onLine`, no retry, no queue and no request timeout (`src/lib/supabase.js` is a plain `createClient`).

| Where | What happens | Fix | Sev | Conf |
|---|---|---|---|---|
| `src/lib/dayLines.js:67-77` | `writeLineDraft` never stores `anchor`, but `readLineDraft` reads it. Tag a line as anchor, close or get killed, reopen: the chip is off and it saves as a plain line. | Write `anchor` into the draft. | medium | sure |
| `src/screens/write/SoundSheet.jsx:365-407` | The clip lives only in memory, so a WebView kill or session expiry loses it. If the upload succeeds and the insert fails, then cancel or redo, the WAV is orphaned in `journal-audio`. | Remove the uploaded path on cancel or redo. Accept the in-memory limit, or keep the blob in IndexedDB. | medium | sure |
| `src/lib/store.js:593-600, 748-756` | A failed check-in or mood rolls back with no message: the tick appears, then vanishes. In LineWrite a rolled-back mood still feeds the line's band. | Show the existing "couldn't save that" toast on rollback. | medium | sure |
| `src/screens/write/LineWrite.jsx:85-110` | With no timeout, "saving…" can hang. Close, reopen (the draft restores), type; then the first request lands, clears the draft and navigates away from the new screen. Saving again makes a duplicate. The field stays editable while saving. | Guard the post-save navigate and clear with a mounted ref, and make the field read-only while saving. | medium | likely (a stalled-request test settles it) |
| `src/lib/store.js:999, 1020, 1043, 1061, 1188, 1219, 1252-1256, 1276, 1365` | The anchor columns are live, so `ANCHOR_NAMES`/`ANCHOR_GROUP` fallbacks can now only fire on a stale schema cache. When they do, a line saves without its anchor and reports success. `loadAnchors` hides the error from logs. `missingColumn`'s loose `/column/i` widens what is swallowed. | Remove the anchor and `CONTINUES` fallbacks and the silenced log. Keep the others until their migrations are confirmed live (Q2). | medium | sure |
| `src/screens/write/BloomWrite.jsx:136, 182-183, 210` | The photo uploads when picked. Replace, remove or abandon leaves the file in storage. | Remove the previous file on replace or remove. | low | sure |
| `src/screens/write/WordsSheet.jsx:36-48` | The draft keeps text, quote and source only. Tags, marks and background are lost on close. | Include them in the draft. | low | sure |
| `src/screens/Write.jsx:345-353` | /write ignores the upload error, so an oversized photo just doesn't appear. Desktop only. | Show `err.message`. | low | sure |
| `src/screens/scroll/ScrollEditForm.jsx` | No draft, so closing with unsaved edits loses them without asking. | Ask before closing, or keep a draft. | low | sure |

### Area 2. Who can see what

**What I checked:** every policy and function in the repo, the edge function, signing, client auth and secrets. **What is solid:**
- The edge function has `verify_jwt = true` and takes the user id from `auth.getUser()`, never the body.
- `purge_user_data` (newest in `20261218000002:58-87`) is service-role only with `search_path` set, and covers every table the client touches, plus `note_deck`, `journal_backup`, `practice_merges`, `weekly_reviews`, `intentions` and `feelings`.
- The anchor, sound, continues, mandala and onboarding columns all live on rows it deletes.
- `journal-audio` policies are owner-folder only (`20261220000002_sound.sql`).
- `rewrites_own` is correct.
- Signing runs under the caller's JWT, so a path can't be signed into another folder if the live policies match.
- `detectSessionInUrl: false`.
- Only the anon key is in tracked files, history and the bundle.

**What the repo cannot prove:** the RLS for `users`, `journal`, `note_deck`, `checkins`, `moods`, `practices`, `custom_tags`, `debriefs`, `debrief_types`, `journal_backup`, `practice_merges`, `weekly_reviews`, `intentions` and `feelings`, and the `note-images` storage policies. None of them is defined in the repo (see Q3 to Q6).

| Where | What happens | Fix | Sev | Conf |
|---|---|---|---|---|
| `supabase/functions/delete-account/index.ts:107-127`; `src/components/ProfileMenu.jsx:267-276` | Purge succeeds, then auth deletion fails: a 500, and the client keeps the session and cached state on an emptied account. Later sign-in finds no `users` row and routes to onboarding, where sign-up fails because the email exists: a dead end. If purge fails, storage has already been emptied, so rows point at missing files. | On any 500, retry once and then wipe and sign out anyway. Purge before emptying storage. | medium | sure |
| `src/lib/store.js:187` | `restoreFromSupabase` selects `users` by `email`, not `id`. It is safe only if the users SELECT policy is `id = auth.uid()` (Q4). | Select by `id = auth.uid()`. | medium | sure about the code |
| `src/lib/store.js:1586-1603`; `src/components/SignedImg.jsx` | Images are signed for 3600s and cached for 55 min, so a late cache hit can have about 5 min left. There is no `onError` re-sign; on failure the raw private URL is used and the image is blank. Audio: if signing fails, tapping play does nothing. | On error, drop the cache entry and re-sign once. | low | sure |
| `src/lib/dayLines.js:46` | With no user id the line draft key is `bloom.lineDraft.anon`, shared by anyone signed out. | Write no draft without a user. | low | sure |

### Area 3. What leaves the device

**What I checked:** Sentry, analytics, console calls, network hosts and storage keys. **What is solid:**
- Sentry (`src/main.jsx:12-46`) has `enabled: import.meta.env.PROD` and `sendDefaultPii: false`.
- Its integrations drop the default Breadcrumbs and Replay, then re-add breadcrumbs with `{ dom: false, console: false }`.
- `beforeBreadcrumb` drops `ui.click`, `ui.input` and `console`, and cuts fetch/xhr URLs to the pathname.
- `beforeSend` deletes `request.data`, `request.query_string` and `extra`.
- The user is set as `{ id }` only and cleared on sign-out.
- The only capture is the ErrorBoundary. Navigation breadcrumbs carry only built-in ids.
- There are no analytics of any kind.
- Fonts and onboarding images are bundled.
- The only hand-written fetch is to your own edge function.

**localStorage:** see X3 for the keys not cleared on sign-out. Account deletion clears everything.

| Where | What happens | Fix | Sev | Conf |
|---|---|---|---|---|
| `src/lib/store.js:1835` | The sign-out clear is a hand-kept allow-list and has already drifted once (X3). | Clear everything except named device flags. | low | sure |
| `src/main.jsx:36-44` | `event.request.url` and exception messages are sent unscrubbed. Safe today (`capacitor://localhost/<route>?mode=…`), but a future route carrying text would ship it. | Cut `request.url` to the path in `beforeSend`. | low | sure |
| `src/lib/native.js:104`; `src/lib/store.js:30` | The local log prints practice labels and whole Supabase error objects (whose `details` can echo a tag). It doesn't reach Sentry, but it's visible in Xcode or Web Inspector. | Log ids, not labels. | low | sure |

### Area 4. Dates, days and time zones

**What I checked:** every day key and comparison. **What is solid:**
- `todayKey` (`store.js:942`) and `localDateKey` (`anchors.js:31`) use local getters.
- Stored keys are parsed at local noon.
- `isReadToday` and `markAnchorRead` use the local midnight as an instant.
- `dayNumber`/`isoWeek` use `Date.UTC` deliberately.
- Today rolls over within a minute: a 60s tick, after which lines, kept rows and anchors reload and re-pick.
- Daily reminders use calendar triggers, so they follow a time-zone change.
- The suite passes under three extreme time zones.

**Two percents (H6):**
- **Today** (`todayBloom.js:36-45`): for each placed need it counts distinct practices done, capped at `MODE_MAX_BUBBLES` (exploration 3, appreciation 2, nourishment 1, survival 1). It divides by the sum of the caps, 13 for the standard nine. This is the product's stated rule, the one the mandala and onboarding explain.
- **Data** (`Data.jsx:202-207`, `dataStats.js:90-99`): a need with any check counts as met, divided by needs placed, with no caps. It is labelled "% of needs met".
- Streaks add a third rule: a need is met only when every active practice is done (`streaks.js:52-59`).
- **Which is right:** Today's, because it is the one the app teaches. Data should call `practicePercent` for each past day, or relabel its number as a different measure.

| Where | What happens | Fix | Sev | Conf |
|---|---|---|---|---|
| `src/lib/streaks.js:15-19` | `dayBefore` builds local noon, then reads it back with `toISOString().slice(0,10)`. At UTC+13/+14 (New Zealand in summer, Samoa, Tonga) noon is the previous UTC day, so the walk skips every other day: a 10-day run shows about 5 and the strip shows alternate days. | Format with the local key helper. | medium | sure |
| `supabase/migrations/20261223000002_notes_to_anchors.sql:30` | Migrated anchors got `date_key` from the UTC date of `created_at`. A note saved at 7pm on Dec 19 in Los Angeles shows "dec 20" in the open anchor (`AnchorOpen.jsx:52`), the tile meta (`KeptForToday.jsx:71, 148`) and Threads' day grouping (`scroll.js:45`). | One-time client repair of rows with `source_note_id` (`date_key = local date of created_at`), or display those from `created_at`. | medium | sure |
| `src/screens/Data.jsx:721, 724` | `dayKeys` and `range` are memoised without today, so a Data screen left open past midnight keeps yesterday as "today". | Add the day to the memo deps. | low | sure |
| `src/screens/write/LineWrite.jsx:31-32` | `slot` and `now` are frozen in state while `today` is recomputed, so a line started at 11:58pm and saved at 12:01am carries "evening" under tomorrow. | Freeze the date with the slot, or recompute both on save. | low | sure |
| `src/lib/native.js:155` | One-shot item reminders use `{ at: Date }`, so after a time-zone change they ring at the old wall time until the next rebuild. | Accept it, or use `on:` for these too. | low | likely |

### Area 5. State, effects and rendering

**What I checked:** store.js, Today.jsx, App.jsx, the wall, keys and the bundle. **What is solid:**
- Every listener, interval, observer and rAF has a cleanup.
- List keys are stable ids.
- `shuffleWall` is a pure function of a module-level seed, so re-renders, opening a card and marking an anchor read do not reshuffle.
- Stored `image_w`/`image_h` are used first.
- Threads pages by month.

| Where | What happens | Fix | Sev | Conf |
|---|---|---|---|---|
| `src/lib/store.js:1212-1228` | `loadScroll` has no paging, so PostgREST stops at 1,000 rows. Past that, the oldest entries drop out of Threads, the tag counts and the anchors list. Check-ins were fixed for exactly this (`:152`). | Use `fetchAllRows` paging. | medium | sure |
| `src/lib/store.js:357, 388, 438-465, 675, 777-866`; `src/main.jsx:59` | Network writes run inside `setState` updaters under StrictMode. In dev, `addPractice` sends two inserts and leaves a duplicate practice. In prod, React may replay updaters. | Compute the next value from the ref, set it, and call Supabase outside the updater. | medium | sure |
| `src/lib/store.js:369, 393, 455, 560, 855` | Rollback restores the whole snapshot. If practice A's insert fails after B was added, both vanish from the UI while B is saved. | Roll back only the failed item. | medium | sure |
| `src/App.jsx:127-128, 296-309`; `src/lib/keyboard.js:49-63` | Each keyboard-inset change re-renders the whole app shell and the current route. On Today that reruns `createDataStats(...).getPracticeStats()` over all history (`Today.jsx:147-153`). | Set `--kb` on the element directly, not through React state, and memoise Today's stats. | medium | likely (not profiled) |
| `src/screens/Today.jsx:198, 255-279, 296-595, 845-880` | About 300 lines of a composer that is never rendered still run on every mount: a journal fetch with no stale guard, about 20 state hooks, a localStorage draft effect, and five derived values nobody reads. | Delete the dead composer. | medium | sure |
| `src/lib/anchors.js:63-67`; `src/screens/Today.jsx:201-208` | Coming back to Today: anchors re-sort (read ones first), so they swap slots. Kept rows and anchors load separately, so the wall draws and then re-packs. | Order picked anchors by the wall seed, and cache the last rows at module level. | medium | sure |
| `src/screens/Today.jsx:771-819` | Moods are copied into local state, and the sync only fills empty slots. A mood logged from /line for an answered slot doesn't show on Today until it remounts. | Read from `state.moods`. | low | likely |
| `src/App.jsx:18-46` (bundle) | There is one 1.19 MB chunk (381 kB gzip). Log, Write, the writing rooms, `components/loam`, DeskShell and the old Data screen are all imported eagerly, so a phone parses them on first launch. `lazy()` is used only for two dev screens. | `lazy()` the old and desktop-only screens. | medium | sure |
| `src/App.jsx:190` | The loader timeout is never cleared. | Clear it. | low | sure |
| **Wall reshuffle timing (intent)** | A new order comes only on a cold start or after 10 minutes away (`AWAY_MS`), not "on each open". | Confirm intent (Q12). | question | sure |

### Area 6. Capacitor and the real phone

**What I checked:** the plugins (only haptics, local-notifications and splash-screen; no keyboard, app or browser plugin), `capacitor.config.json`, Info.plist, keyboard, safe areas, notifications, mic, photos and links. **What is solid:**
- `viewport-fit=cover` with `contentInset: never`, and every fixed bar, sheet and AnchorOpen uses the safe insets.
- The 30s WAV at 22,050 Hz mono is 1.26 MiB, under the 3 MB bucket limit.
- Every rebuild cancels the full id ranges, so there are no duplicate notifications.
- "All reminders" off cancels and schedules nothing.
- Sign-out and deletion cancel pending notifications.
- `target="_blank"` is handed to Safari by Capacitor (`WebViewDelegationHandler.swift:316-320`), so the app page is not replaced.
- `/capture` without state falls back to WordsSheet.

**Every notification string a person can receive:**
- **Mood:** title "Mood check". The body is one of:
  - "Good morning. How are you feeling right at this moment?"
  - "Good afternoon. How are you feeling right at this moment?"
  - "Good evening. How are you feeling right at this moment?"
- **Practice:**
  - title "Streak · {label}", body "{n} days so far. Today makes {n+1}, if you're up for it.";
  - title "Skipping? · {label}", body "{d} days since the last one. Sometimes that's just the season.";
  - title "{label}", body "This is usually about when you do it.";
  - grouped: title "{a} and {b}" or "{a}, {b} and {c}", body "This is usually about when you do them."
- **Checklist item:** title "{practice label}", body "{item text}".
- **Timer:** title "Time’s up", body "{label}: your {m} minute is done." or "{label}: your {m} minutes are done."

| Where | What happens | Fix | Sev | Conf |
|---|---|---|---|---|
| `src/screens/write/SoundSheet.jsx:174-247` | No `track.onended`/`onmute` or `recorder.onerror`. After a phone call mid-recording, the wall-clock timer passes 30s and `finish()` saves a short or silent clip with no message. | Stop and keep what was captured when the track mutes or ends, and say so. | medium | likely |
| `src/lib/audio.js:16` | An imported file can be up to 40 MB and is decoded whole to PCM. A long voice memo could take hundreds of MB and get the web view killed. | Cap by duration before decoding. | medium | likely (test a 30-minute memo) |
| `src/App.jsx:262-275`; `src/lib/store.js:316` | There is no resume listener. `visibilitychange` only reschedules reminders, and SIGNED_IN returns early for the same user, so data written on another device stays stale until a cold start. | Refetch the day on resume after N minutes. | medium | sure |
| `src/lib/keyboard.js:52` | The 80px threshold ignores a hardware keyboard's shortcut bar (55-70pt), so `--kb` stays 0 and the bar can cover the mood chips. | Lower the threshold, or use the shortcut bar's height. | low | likely |
| `src/lib/native.js` (`cancelAllNotifications`) | Notifications already delivered, showing practice and item names, stay in Notification Center after sign-out. | Also remove delivered ones. | low | sure |
| caps across `native.js`, `practiceTypes.js:28` | "3 reminders" applies to practices only. Moods (3) and item reminders (up to 20) add on, for up to 26 a day, against the priming copy "three nudges a day". | Make the copy or the cap match. | low | sure |
| `ios/App/App/Info.plist` | `UIRequiredDeviceCapabilities` is `armv7` (left from the template), and landscape is allowed on iPhone while no left/right insets are used. `capacitor.config.json` `appName` is still "Loam". | Use `arm64` and portrait only, and rename. Touches `ios/`. | low | sure |

### Area 7. Accessibility

**What I checked:** dialogs, focus, names, contrast, targets, text size, motion and colour. **What is solid:**
- `Sheet` has a dialog role, `aria-modal`, Escape and focus return.
- Most glyph controls are named.
- The global reduced-motion rule (`index.css:421-427`) covers every CSS animation.
- Colour is never the only signal: swatches sit beside names, and state uses `aria-pressed`.

**Text size:** there are 520 px font declarations and 0 rem, so iOS larger text does nothing. The cheapest route is `@capacitor/text-zoom`: read the preferred zoom on launch and resume and apply it, with no CSS rewrite. Then check fixed-height tiles for clipping. The longer route is `html { font: -apple-system-body }` plus a px→rem pass.

| Where | What happens | Fix | Sev | Conf |
|---|---|---|---|---|
| `src/components/Sheet.jsx:20-34`; `src/screens/today/useSheet.js:18-31`; `src/components/ProfileMenu.jsx:224-235` | No Tab trap. Only `DesktopModal` has one, and it is unused. With a keyboard, Tab walks out of sheets, AnchorOpen and the profile into the page behind. | A shared hook that traps Tab or sets `inert` on the app root. | medium | sure |
| `src/components/ProfileMenu.jsx:568-574` | The phone panel has `role="dialog"` but no `aria-modal`, and the app behind isn't inert, so VoiceOver swipes onto Today under the scrim. | Add `aria-modal`, or inert the root. | medium | sure |
| `src/index.css:411-418` | The global ring is `rgba(26,26,26,.3)` (about 1.9:1). These have no local override: KeptOpen `.fold`/`.openAction` (invisible on dark cards), the non-flush Sheet (RevisitSheet), TagPicker, ThreadTiles, UpdateToast and the Today lightbox. | Make the global ring `2px solid var(--bloom-ink)`, and light on dark surfaces. | medium | sure |
| See list | About 24pt tall: `TodayBloom .textBtn`, `.moodSlot`, `TodayMandala .textBtn`, `Threads .link`, `.modeSwitch` "switch to everything", the practices `open ↓`. About 16pt: PracticeSheet "change type". About 26pt: Sheet close text. About 34pt: Sheet `.plain` "cancel/not now". 32pt: `dotBtn`, Scroll close, the ManageTags ✕. | Add `min-height: 44px` with centring, or a padded `::after` hit area. | medium | sure |
| `src/screens/data/DataBloom.jsx:121` | Each grid cell's state is an `aria-label` on a bare `<i>`. Labels on generic elements may be ignored, so the cells read as empty. | Put the label on the `role="cell"` element. | medium | likely |
| `TodayBloom.module.css:190`, `Scroll.module.css:73`, `CanvasScreen.module.css:108`, `Practices.module.css:118`, `DataBloom.module.css:20`, `OverlayEditor.module.css:46, 68`, `ProfileMenu.module.css:380` | Live text and controls at .55 opacity (about 4.2:1, which fails at 12px), and an off slot's time at .35. That includes the needs and practices "+ add" toggles added in Phase 28. | Floor at .65 for anything not disabled. | low | sure |
| `Today.jsx:105, 189, 745`, `App.jsx:226`, `keyboard.js:78`, and others | JS `scrollIntoView({behavior:'smooth'})` ignores reduced motion. | One helper that returns `auto` under reduce. | low | sure |
| `src/components/JournalTags.jsx:64-69` | A `span role="button"` inside a button, unreachable by keyboard. | Make it a real sibling button. | low | sure (use in Bloom screens unconfirmed) |

### Area 8. The old app that is still here

**What I checked:** routes, the revisit queue, dead code, mode words and names. **What is solid:**
- `/rewrite` is fully in the new look and model.
- `/write` sends phones back to Today.
- The revisit and anchor columns never cross in the data.

| Where | What happens | Fix | Sev | Conf |
|---|---|---|---|---|
| `src/screens/Threads.jsx:433` → `/log`; `src/App.jsx:339` (`/drafts` → `/log`) | The old drafts page is reachable from Threads in the full Loam look (Drafts/Log CSS, `components/loam`, no `data-bloom`). Its archive selects no `kind`/`link_url`/`audio_path`/`anchor`, so photos, links, sounds and anchors show as plain drafts. It writes `favorite`, the revisit columns and check-ins, which the new screens never read. | Retire the link and redirect, or filter it to old rows and drop its revisit and favourite controls. | medium | sure |
| `src/screens/write/WordsSheet.jsx:164` → `ShapesFlow` | "the writing rooms →" opens the old Loam rooms on a phone. The revisit room reads and clears `revisit`/`revisit_question` (`ShapesFlow.jsx:109`). | Restyle, or drop the revisit room and point "pick up" at anchors. | medium | sure |
| `RevisitSheet`, `loadRevisitQueue`, `settleRevisit` | Two "come back to this" flags run side by side: revisit is shown only in /log and the rooms, anchors only in Today and Threads. `maslow:revisit-changed` is fired with no listener anywhere. | Pick one. Keep the columns for old builds. | low | sure |
| `src/screens/CanvasScreen.jsx:159, 208` | The needs page renders raw keys (exploration / appreciation / nourishment / survival), while Today, onboarding and Data say passion / joy / function / survive (`ZONE_SHORT`, `Onboarding/flow/data.js:40-46`). `MODE_ORDER` is copied by hand in `OnboardingAccount.jsx:18` and `Bloom.jsx:59`. One constant could serve all of them. | Add a `label` (the `ZONE_SHORT` word) to `MODES`, render `MODES[m].label` everywhere, and import `MODE_ORDER`. | medium | sure |
| Dead code, safest first | **1.** Unused tokens `--loam-paper-2`, `--loam-min-text`, `--loam-stack`, `--loam-badge` (`index.css:195-251`), and the unused 9-component import at `Today.jsx:13`. **2.** CSS modules with no importer: `Onboarding.module.css` (254), `Canvas.module.css` (200). **3.** Components with no importer: `BrandMark` (24), `ModeShapesRow` (71), `LiveCanvasCard` (269), `DesktopModal` (149), `LoamSplash` (146), `DebriefForm` (241), `PeakDebriefForm` (187), `DebriefStatsCards` + `DonutChart` (208), `LadderSection` (362), `DesktopNav` + `LoamMark` + `loamMarkGeometry` (94; drop its path from `anchors-retire.test.jsx:116`). **4.** Unused exports in `components/loam/index.jsx`: `PullQuote`, `IndexRow`, `WriteBlock`, `LoamTabBar`. **5.** store.js exports with no caller: `weekKey`, `signUpWithPassword`, `loadRewrites`, `updateJournalEntryText`, `saveJournalEntry`, `loadUserCreatedAt`, `loadPracticeCompletionStats`, `saveDebriefType`, `deleteDebriefType`. **6.** The roughly 300-line dead composer in `Today.jsx:296-593`, with `loadRevisitQueue`. | Delete in that order. | low | sure |
| Desktop only | `screens/Data.jsx` (828) with StrataRibbon, RootsSection, ThreadsSection, StreaksRail, NeedsSection and DaypartTabs; `Write.jsx`, `EarlierToday`, `DeskDrafts.module.css`. They are imported eagerly by `DeskShell`. | Leave them with the desktop shell, but lazy-load it. | low | sure |
| Names | Only these mislead: `loadJournalEntry` returns one string joining a day's entries; `MODE_LABEL` in `lib/threads.js:16` is the Threads view switch, not a need mode; `toggleJournalRevisit` / `toggleJournalFavorite` set rather than toggle. | Rename those three when nearby. | low | sure |

### Area 9. The tests

**What the 735 are worth:** good coverage of the pure logic in `src/lib` (anchors, scroll, capture payloads, reminder plans, dates; time-zone explicit), and of component wiring at a mocked store. They say nothing about the database, storage, auth, `useAppState` or the build.

**Areas with no test at all:**
- area 3 (Sentry scrubbing);
- area 10 (none of the check scripts is tested);
- area 7 (no axe);
- areas 2 and 11, apart from source-text regex checks.

**Partly covered:** area 6 (notifications mocked; keyboard, mic and picker untested).

**Stubbed everywhere:** 10 files mock `lib/supabase`, 17 mock `lib/store`, and `rpc`/`storage`/`auth` are no-ops. So no test can catch:
- RLS or storage folder policies;
- CHECK, NOT NULL or unique constraints (X1 is exactly this);
- FK cascades;
- definer functions and their grants;
- bucket limits;
- whether a migration is applied;
- real PostgREST error shapes (the fallbacks are tested against hand-typed messages).

**The skipped test** is `tests/unit/swipe-picks.test.js:232`, `it.runIf(process.env.RELEASE)`: the release check for placeholder pictures. It's fine, and `check:deck` repeats it.

| Where | What happens | Fix | Sev | Conf |
|---|---|---|---|---|
| `tests/e2e/delete-account.spec.js:52-56, 113-133, 162, 187` | The table list omits `rewrites`. It seeds only `note-images`, never `journal-audio` or anchors. It calls the function by raw fetch and then runs `localStorage.clear()` itself, so its "storage is empty" check can only pass. | Add `rewrites`, an audio object and an anchor, and drive the real UI. | medium | sure |
| `tests/unit/profile-27.test.jsx:379-392`; `tests/unit/anchors-retire.test.jsx:132-149` | The delete-account and migration "tests" match source text with regexes. A SQL error or wrong grant passes; a reformat fails. | Treat them as lint, and test behaviour against a local Supabase. | medium | sure |
| `wall-edit.test.jsx:155-161`, `threads-blooms.test.jsx`, `wall-order.test.jsx`, `make-it-yours.test.jsx`, `write-rooms.test.jsx:70-96` | Assert markup and copy only, and would pass with the save or delete call removed. (kept-open, capture-tags, sound-play, sound-file and line-write do assert the call.) | Assert the store call and its failure path for each sheet that saves. | medium | sure |

**Five tests worth writing:**
1. **RLS isolation on a local Supabase.** With B's JWT, select, update and delete A's journal row (including the anchor fields), and sign or list A's `journal-audio/<A>/x.wav`. Every attempt should come back empty or as an error.
2. **Delete-account end to end.** Seed every table `purge_user_data` touches, plus objects in both buckets. Call the function and expect zero rows, zero objects and no auth user.
3. **useAppState lifecycle.** Load, persist, sign out, then a second user loads. Nothing of the first user should be left in memory or storage. This would have caught X3.
4. **A failed save keeps the words, on every save path.** For line, words, sound, the kept-open edit and check-in: when the store returns an error, the text and draft stay and the person is told.
5. **Migrations apply in order.** Run `supabase db reset` on the repo's migrations, then insert one row of each `kind` the app writes (this would have caught X1). Check that the expected columns, policies and grants exist.

### Area 10. The checks and the build

**What I checked:** all five scripts, prebuild, dependencies and the CSP. **What is solid:**
- All checks pass.
- `check:type` misses the `font:` shorthand, rem/em, `clamp()`, `var()` and computed JSX sizes, but a search found nothing under 12px reaching a screen through them. The smallest are 12px in the shorthand and a 12px token.
- The Capacitor packages are all 7.x and agree with each other; `@sentry/react` matches the Capacitor SDK's pin.

**A useful banned list** (case-insensitive, over all string literals and JSX text):
- `\bstreaks?\b`, `mandal-?art`, `\bharada\b`
- `\btherap(y|ies|ist|eutic)\b`, `\bcur(e|es|ed|ing)\b`, `\bheal(s|ing|ed)?\b`
- `\b(treat(s|ment)?|diagnos\w*|clinical(ly)?)\b`
- a proximity rule for claims: `(reduc|reliev|lower|eas|manag|overcom|beat|fix|treat|cur|calm)\w*\W+(\w+\W+){0,3}(anxiety|anxious|stress|panic|worry)`, plus `(anxiety|stress)[- ](free|relief)`
- keep `vibrations?` and `\bshapes\b`

Allow-list "self-reflection, not medical care" and the onboarding lines about anxiety that make no claim of effect. **Today it would flag:**
- `notifCopy.js:20` (`Streak ·`);
- `StreaksRail.jsx:94, 115`, `Data.jsx:464, 529` (desktop);
- the onboarding alt text at `OnboardingFlow.jsx:215` ("streaks");
- the dead `dataStats.js:798`.

The proximity rule flags nothing today. The nearest is the dead `DebriefForm.jsx:109`, "turn an anxiety episode into a growth moment".

| Where | What happens | Fix | Sev | Conf |
|---|---|---|---|---|
| `package.json:15` | `prebuild` runs lint, type and deck, but not `check:banned`, `check:css` or the tests. Git history shows the checks were added one at a time, with no note that leaving these out was deliberate. | Add banned (once widened), css and `vitest run` to prebuild. | medium | likely-unintended |
| `vercel.json:29` | The web CSP is `Content-Security-Policy-Report-Only` with no report endpoint, so it is enforced nowhere and reports nowhere. It lists unused Google Fonts hosts. The iOS web view has no CSP at all. The policy matches the built bundle, so enforcing it looks safe. An Unsplash picker would need `images.unsplash.com` in `img-src` (plus `api.unsplash.com` in `connect-src` if called from the client). | Enforce it, drop the font hosts, and add it as a `<meta>` in `index.html` for the web view. | medium | sure |
| `npm audit --omit=dev` | 3 issues (2 high, 1 moderate). `react-router` 6.30.6 has open-redirect, SSR and ReDoS advisories; the fix is v7, and exposure is low (no navigation from user input, no SSR). `ws` 8.22.0 comes via realtime-js and is Node-only; `npm audit fix` resolves it. | `npm audit fix`; plan the router move. | medium | sure |
| `package.json` | Unused: `@dnd-kit/core`, `@dnd-kit/sortable`, `@tabler/icons-react`, `html-to-image`, and dev `@testing-library/user-event`. | Remove them. | low | sure |
| `scripts/check-css-tokens.mjs:11, 32` | Only bare `var(--x)` in `.css` is checked; `var(--x, fallback)` and JSX are not. Hidden today: `--on-dark` (`FrequencyCard.module.css:254, 276, 282`, `LadderSection.module.css:110`) and `--expl-deep` (`LadderSection.module.css:16`) are never defined. | Match `var\(--name[,)]` and scan `.jsx`. | low | sure |
| `scripts/check-swipe-deck.mjs` | Only fails with `RELEASE=1`, which no script sets. | Set it in `ios:sync`. | low | sure |

### Area 11. Migrations and the schema

**What I checked:** all 18 migrations. Everything from Phase 0 on is additive and idempotent. No `NOT NULL` without a default; every new check is `NOT VALID`; no triggers added. Both anchor indexes have a matching query.

**What's missing from the repo:**
- base tables: `users`, `journal`, `checkins`, `moods`, `practices`, `custom_tags`, `debriefs`, `debrief_types`, `note_deck`, `intentions`, `feelings`, `weekly_reviews`, `practice_merges`, `journal_backup`;
- RPCs: `save_canvas`, `append_note_history`, `reorder_note_deck`, `resolve_checkin_practice`;
- the `enforce_note_deck_min` trigger and its `app.bypass_deck_min` setting;
- the RLS policies, the `note-images` bucket policies and pg_cron.

**Cheapest honest fix:** run `supabase db dump --schema public,storage`, schema only, once. Commit it as `supabase/schema/baseline-YYYYMMDD.sql`, outside `migrations/`, headed "documentation, do not run". Regenerate it after each migration so drift shows in a diff.

**Columns nothing new reads or writes:**
- `journal.lens` (0 references in `src/`);
- `journal.inspo_need` (comments only);
- `users.note_to_self`;
- `journal.source_note_id` (used only by the copy migration and wanted by H1's fix);
- the `note_deck` table (old builds only).

The revisit columns are not dead: `/log`, `/write` and the rooms use them.

**`journal_backup`:**
- Nothing in the repo creates it. `AUDIT.md:109-117` (October) recorded it with `rowsecurity: false`, meaning any signed-in user could read every row. It most likely holds a second copy of people's journal text.
- Account deletion does clear it: `purge_user_data` deletes `WHERE user_id = p_user_id`. That only reaches rows whose `user_id` is set and matches.
- The security advisor list you quoted doesn't mention RLS being disabled, which Supabase reports as an error. So it may have been fixed by hand; see Q5.

| Where | What happens | Fix | Sev | Conf |
|---|---|---|---|---|
| `20261010000001_retire_sms.sql:16-23`; `20261017000001_harden_db.sql:21` | The chain can't be replayed in either order. In filename order `harden_db` updates `users.phone` after it was dropped. In live order `retire_sms` errors on `cron.unschedule` of a job already gone. | Guard both. | medium | sure |
| `20261218000002_bloom_mandala_rewrites.sql:53-68` | The purge header says "wrapped in IF EXISTS", but the deletes are plain. Dropping any legacy table later (`note_deck`, `journal_backup`) makes every account deletion fail. | Guard each legacy delete with `to_regclass`. | medium | sure |
| `20261223000002_notes_to_anchors.sql` | Re-running it (a `db push` to a new environment) brings back notes the person deleted as anchors, because `ON CONFLICT` only sees rows that still exist. | Mark it run-once in its header. | low | sure |
| `20261016172826_practice_types`, `20261016202004_custom_needs` | `ADD CONSTRAINT` without a guard, and validated. They are already applied, so this matters only on replay. | Guard them if the chain is ever replayed. | low | sure |

### WebKit pass

I ran 16 screens in Playwright WebKit (webkit-2336) at 390×844 with the existing stubs. They are in `~/Desktop/loam-screens/bloom/29-webkit-*-390.png`:
- Today: top, wall, wall end
- the opened anchor
- the add chooser
- /line, empty and with tags
- Threads with the anchors chip
- profile
- reminders, with the set-a-time sheet
- needs, with the move sheet
- practices
- the timed builder
- tags

**Results:**
- There were no page errors.
- All three fonts (Schibsted Grotesk, DM Sans, DM Mono) loaded.
- Nothing overflows horizontally, and the sticky and fixed bars (tab bar, sheets, the full-screen anchor) sit where they do in Chromium.
- The only real difference: the native `<input type="time">` in the set-a-time sheet draws without its clock icon and narrower. That is WebKit's own control, not a layout bug.
- Desktop Playwright WebKit is not the iOS web view: no keyboard, no safe areas, no permission prompts. So this pass says nothing about H7, X2 or the safe-area findings.

---

## 4. Questions

**Need the live database:**
- **Q1.** What is the live `kind` check? `select pg_get_constraintdef(oid) from pg_constraint where conname = 'journal_kind_valid';` and `select count(*) from journal where kind = 'sound';` (X1).
- **Q2.** Are these all applied live: `words_style`, `sound`, `inspo_need`, `image_dimensions` and `journal_continues`? Before removing their fallbacks, run `select column_name from information_schema.columns where table_name = 'journal';`.
- **Q3.** Is RLS enabled on every table in area 2's list, and does any policy use `USING (true)` or `TO anon`? Run `select tablename, rowsecurity from pg_tables where schemaname = 'public';` and `select * from pg_policies where schemaname = 'public';`.
- **Q4.** Does the `users` SELECT policy restrict to `id = auth.uid()`? The app selects by email. How many `users` rows have no matching auth user? `select count(*) from users u where not exists (select 1 from auth.users a where a.id = u.id);`
- **Q5.** `journal_backup`: is RLS on, what are its columns, how many rows have a null `user_id`, and are any left for deleted accounts? `select relrowsecurity from pg_class where relname = 'journal_backup';` and `select count(*), count(*) filter (where user_id is null) from journal_backup;`
- **Q6.** The `note-images` storage policies: owner-folder INSERT/SELECT/DELETE, no leftover public SELECT, and its size and MIME limits.
- **Q7.** The three definer functions. Does each scope by `auth.uid()` and never take a user id? Most of all `reorder_note_deck(p_positions)`: if it updates by row id without `user_id = auth.uid()`, any user can move another's cards. Also: `save_canvas` is called by the current app (`store.js:852`); the other two only by old builds. Fix `search_path` on `enforce_note_deck_min`. Find who holds EXECUTE on `pg_net`'s functions. Run `select pg_get_functiondef('public.reorder_note_deck'::regproc);` and the same for the other two.

**Need a real iPhone:**
- **Q8.** Does the photo picker hand `<input accept="image/*">` a file with GPS? Upload a small geotagged photo and inspect the stored object (H2).
- **Q9.** On /line: does `autoFocus` raise the keyboard? Does tapping a chip drop it? When the visual viewport pans, does the top bar slide off? How many lines are visible on an SE (H7)?
- **Q10.** With no `NSMicrophoneUsageDescription`, does recording crash the app or show "denied" (X2)? And after adding it, does a call mid-recording save a silent clip?
- **Q11.** Lock-screen previews show practice and checklist item names. Is that acceptable, or should reminders hide content?

**Need your intent:**
- **Q12.** The wall reshuffles only on a cold start or after 10 minutes away, not on every open of Today. Is that what you want?
- **Q13.** Should `/log` and the writing rooms stay reachable from the phone? Right now they show the Loam look, mis-render blooms and run the revisit queue.
- **Q14.** Should the needs page say exploration/appreciation/nourishment/survival, or the passion/joy/function/survive used everywhere else?

---

## 5. Suggested fix phases

Most valuable first. Database and edge-function work is kept in its own phases.

| Phase | What | Findings | Size |
|---|---|---|---|
| **30a. Before testers, client only** | Clear all `bloom_*`/`bloom.*` keys on sign-out (flip to keep-list); store `anchor` in the line draft; always re-encode photos; skip archived practices in reminders and the count, and clear `reminder_on` on archive; skip the storage removal for `source_note_id` rows; neutral copy for repeating practice reminders. | X3, H1, H2, H3, H8, area 1 anchor draft | M, 2 commits |
| **30b. iOS config** (needs your go-ahead to touch `ios/`) | `NSMicrophoneUsageDescription`; reword the camera and photo strings; `appName`; `arm64`; portrait only. | X2, area 6 plist | S, 1 commit |
| **30c. Database** (one migration, applied by you) | Widen `journal_kind_valid` with `'sound'`; RLS on `journal_backup` if still off; `search_path` on `enforce_note_deck_min`; guard the purge's legacy deletes; fix the definer functions per Q7; commit the baseline schema dump as documentation. | X1, Q5, Q7, area 11 | M, after Q1 to Q7 are answered |
| **30d. Check-ins and restore** | Reconcile pending check-ins when the insert resolves; merge on restore; move network calls out of `setState` updaters; per-item rollback; toast on a failed check-in or mood. | H4, H5, area 5, area 1 | M to L, 2 commits |
| **30e. Numbers and days** | Data uses `practicePercent`; streak `dayBefore` local; repair migrated anchor `date_key`; Data memo deps; LineWrite date and slot frozen together. | H6, area 4 | S to M |
| **30f. /line on small phones** (needs a device) | Cap and scroll the panel; drop safe-bottom under the keyboard; mounted guard and read-only while saving; hardware-keyboard threshold. | H7, area 1, area 6 | M |
| **30g. Accessibility** | Strong global focus ring; Tab trap or `inert` for sheets, AnchorOpen and the profile; tags as a dialog; Today lightbox; 44pt targets; .65 opacity floor; text-zoom plugin. | H9, H10, area 7 | M, 2 commits |
| **30h. Checks** | Widen `check:banned`; add banned, css and `vitest run` to prebuild; a `test` script; enforce the CSP (web and meta); `npm audit fix`; remove unused packages. | H11 (part), H12, area 10 | S to M |
| **30i. Edge function and account deletion** | Client retries and then wipes on a 500; purge before emptying storage. Deploy by you. | area 2 | S |
| **30j. Integration tests** | A local Supabase suite: RLS isolation, delete-account end to end, migrations replay, one row of every `kind`; refresh the two e2e specs. | H11, area 9 | L |
| **30k. Legacy and weight** | `lazy()` the old and desktop screens; delete dead code in the area 8 order; decide /log and the rooms (Q13); one mode-label constant (Q14); `loadScroll` paging. | area 5, area 8 | M to L, several small commits |

---

## 6. What I did not review

- **The live database, storage and edge function:** read-only rules, so these are Questions. Nothing about live RLS, policies or definer bodies is asserted as fact.
- **A real iPhone:** every keyboard, safe-area, notification, mic, photo and resume finding is from the code.
- **The desktop shell (`DeskShell`, the old Data screen, `/write`):** looked at only where it reaches the phone or holds dead code. Its layouts and behaviour weren't reviewed.
- **Onboarding flow logic (the sorter, swipe deck):** covered by Phase 17's review and tests; only checked for copy (area 10).
- **Old builds' own code (App Store 1.0.1):** not in this repo. H1 assumes the old app reads `note_deck.image_url`, which its migration comment states.
- **Performance:** not profiled. The re-render finding is from the code path.
- **Edge function `delete-account`:** read in full, but not run.
